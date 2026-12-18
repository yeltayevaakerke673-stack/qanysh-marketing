"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ChannelKey, IdeaChannel } from "@/db/schema";
import { actionCtx, audit } from "@/lib/workspace";
import { isConfigured } from "@/lib/env";
import { errMsg } from "@/lib/sync";
import { getLang } from "@/lib/i18n-server";
import { runChannelIdeas } from "@/lib/ai/prompts";
import { getBrief } from "@/lib/channels/data";
import { CHANNEL_DEFAULTS, CHANNELS } from "@/lib/channels/defaults";
import type { Result } from "./target";

const IDEA_CHANNELS: IdeaChannel[] = ["threads", "pr", "instagram", "ads", "general"];
const STATUSES = ["new", "approved", "used", "rejected"] as const;
type Status = (typeof STATUSES)[number];

function revalidateAll(channel?: string) {
  if (channel && CHANNELS.includes(channel as ChannelKey)) revalidatePath(`/${channel}`);
  revalidatePath("/ideas");
}

export async function saveBrief(form: FormData): Promise<Result> {
  const ctx = await actionCtx();
  const channel = String(form.get("channel")) as ChannelKey;
  if (!CHANNELS.includes(channel)) return { ok: false, error: "Bad channel" };
  const values = {
    account: String(form.get("account") ?? "").trim().slice(0, 200) || null,
    profileUrl: String(form.get("profileUrl") ?? "").trim().slice(0, 500) || null,
    prompt: String(form.get("prompt") ?? "").slice(0, 50000),
    data: String(form.get("data") ?? "").slice(0, 200000),
    updatedAt: new Date(),
  };
  if (values.profileUrl && !/^https:\/\//.test(values.profileUrl)) return { ok: false, error: "Link must start with https://" };
  await db
    .insert(schema.channelBriefs)
    .values({ workspaceId: ctx.ws.id, channel, ...values })
    .onConflictDoUpdate({ target: [schema.channelBriefs.workspaceId, schema.channelBriefs.channel], set: values });
  await audit(ctx, "channel.brief_saved", { channel });
  revalidateAll(channel);
  return { ok: true };
}

export async function generateChannelIdeas(channel: ChannelKey, mode: "ideas" | "drafts"): Promise<Result> {
  const ctx = await actionCtx();
  if (!CHANNELS.includes(channel)) return { ok: false, error: "Bad channel" };
  if (ctx.ws.mode === "demo") return { ok: false, error: "DEMO: AI generation is disabled in demo mode." };
  if (!isConfigured("llm")) return { ok: false, error: "AI is not connected: ANTHROPIC_API_KEY is missing." };
  const lang = await getLang();
  const brief = await getBrief(ctx.ws.id, channel);
  if (!brief.prompt.trim()) return { ok: false, error: lang === "ru" ? "Сначала сохраните промт канала." : "Алдымен арнаның промтын сақтаңыз." };
  try {
    const out = await runChannelIdeas({
      lang,
      channelName: CHANNEL_DEFAULTS[channel].name.ru,
      account: brief.account,
      ownerPrompt: brief.prompt,
      ownerData: brief.data,
      request:
        mode === "drafts"
          ? "Write 5 ready-to-publish post drafts for this channel (kind=draft). Title = short topic, body = full post text."
          : "Suggest 10 content ideas for this channel (kind=idea). Title = the idea, body = 1–3 sentences on angle and why it fits.",
    });
    if (out.items.length) {
      await db.insert(schema.ideas).values(
        out.items.slice(0, 20).map((it) => ({
          workspaceId: ctx.ws.id,
          channel,
          kind: it.kind,
          title: it.title.slice(0, 300),
          body: it.body.slice(0, 5000),
          basis: it.basis,
          source: "ai" as const,
        })),
      );
    }
    await audit(ctx, "channel.ideas_generated", { channel, mode, count: out.items.length });
    revalidateAll(channel);
    return { ok: true, data: { gaps: out.dataGaps } };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function addIdea(form: FormData): Promise<Result> {
  const ctx = await actionCtx();
  const channel = String(form.get("channel") ?? "general") as IdeaChannel;
  if (!IDEA_CHANNELS.includes(channel)) return { ok: false, error: "Bad channel" };
  const title = String(form.get("title") ?? "").trim();
  if (!title) return { ok: false, error: "Title is empty" };
  await db.insert(schema.ideas).values({
    workspaceId: ctx.ws.id,
    channel,
    kind: "idea",
    title: title.slice(0, 300),
    body: String(form.get("body") ?? "").trim().slice(0, 5000),
    source: "manual",
  });
  revalidateAll(channel);
  return { ok: true };
}

export async function setIdeaStatus(id: number, status: Status): Promise<Result> {
  const ctx = await actionCtx();
  if (!STATUSES.includes(status)) return { ok: false, error: "Bad status" };
  await db.update(schema.ideas).set({ status }).where(and(eq(schema.ideas.id, id), eq(schema.ideas.workspaceId, ctx.ws.id)));
  revalidateAll();
  for (const c of CHANNELS) revalidatePath(`/${c}`);
  return { ok: true };
}

export async function deleteIdea(id: number): Promise<Result> {
  const ctx = await actionCtx();
  await db.delete(schema.ideas).where(and(eq(schema.ideas.id, id), eq(schema.ideas.workspaceId, ctx.ws.id)));
  revalidateAll();
  for (const c of CHANNELS) revalidatePath(`/${c}`);
  return { ok: true };
}
