"use server";
import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import sharp from "sharp";
import { db, schema } from "@/db";
import { actionCtx, audit } from "@/lib/workspace";
import { isConfigured } from "@/lib/env";
import { errMsg } from "@/lib/sync";
import { getLang } from "@/lib/i18n-server";
import { defaultConfig, type CompositionConfig, type Format, type LayoutKey } from "@/lib/creative/types";
import { parseConfig } from "@/lib/creative/validate";
import { getVariant, nextCreativeNumber } from "@/lib/creative/service";
import { runCreativeBrief } from "@/lib/ai/prompts";
import { buildFacts } from "@/lib/ai/facts";
import { generateBackground } from "@/lib/integrations/image";
import { addDays, todayIn } from "@/lib/dates";
import type { Result } from "./target";

async function brandDefaults(wsId: number) {
  const kit = await db.query.brandKits.findFirst({ where: eq(schema.brandKits.workspaceId, wsId) });
  return kit;
}

function applyBrand(c: CompositionConfig, kit: Awaited<ReturnType<typeof brandDefaults>>): CompositionConfig {
  if (!kit) return c;
  return {
    ...c,
    colors: { bg: kit.colors.background, primary: kit.colors.primary, accent: kit.colors.accent, text: kit.colors.text, ctaText: kit.colors.background },
    logoAssetId: kit.logoAssetId,
    texts: { ...c.texts, brand: kit.brandName, tagline: kit.tagline ?? c.texts.tagline, location: kit.location ?? c.texts.location },
  };
}

type CopyIn = { headline: string; subheadline?: string; body?: string; cta: string; layout?: LayoutKey; backgroundPrompt?: string };

async function insertCreative(
  wsId: number,
  data: { title: string; audience: string; pain: string; hypothesis: string; keyIdea: string; visualConcept: string; createdBy: "user" | "ai"; post: CopyIn; story: CopyIn; achievementIds?: number[] },
) {
  const kit = await brandDefaults(wsId);
  const number = await nextCreativeNumber(wsId);
  const [hyp] = await db
    .insert(schema.hypotheses)
    .values({ workspaceId: wsId, audience: data.audience, pain: data.pain, hypothesis: data.hypothesis, keyIdea: data.keyIdea, source: data.createdBy, status: "testing" })
    .returning();
  const [c] = await db
    .insert(schema.creatives)
    .values({
      workspaceId: wsId, number, title: data.title, hypothesisId: hyp.id, audience: data.audience, pain: data.pain, hypothesis: data.hypothesis,
      keyIdea: data.keyIdea, visualConcept: data.visualConcept, createdBy: data.createdBy,
      copy: { headline: data.post.headline, subheadline: data.post.subheadline, body: data.post.body, cta: data.post.cta },
    })
    .returning();
  for (const format of ["post", "story"] as Format[]) {
    const copy = format === "post" ? data.post : data.story;
    const layout: LayoutKey = copy.layout ?? (data.achievementIds?.length ? "achievements" : "hero");
    let cfg = defaultConfig(format, { headline: copy.headline, subheadline: copy.subheadline ?? "", body: copy.body ?? "", cta: copy.cta }, layout);
    cfg = applyBrand(cfg, kit);
    cfg.achievementIds = layout === "achievements" ? (data.achievementIds ?? []) : [];
    await db.insert(schema.creativeVariants).values({ creativeId: c.id, format, version: 1, config: cfg as unknown as Record<string, unknown>, backgroundPrompt: copy.backgroundPrompt ?? null });
  }
  return c;
}

export async function createCreativeManual(form: FormData): Promise<Result<{ id: number }>> {
  const ctx = await actionCtx();
  const g = (k: string) => String(form.get(k) ?? "").trim();
  if (!g("title") || !g("headline")) return { ok: false, error: "Title and headline are required." };
  const copy = { headline: g("headline"), subheadline: g("subheadline"), body: g("body"), cta: g("cta") || "Записаться на пробный урок →" };
  const c = await insertCreative(ctx.ws.id, {
    title: g("title"), audience: g("audience"), pain: g("pain"), hypothesis: g("hypothesis"), keyIdea: g("keyIdea"), visualConcept: g("visualConcept"),
    createdBy: "user", post: copy, story: copy,
  });
  await audit(ctx, "creative.created", { id: c.id });
  revalidatePath("/creative");
  return { ok: true, data: { id: c.id } };
}

export async function createCreativeWithAI(idea: string): Promise<Result<{ id: number }>> {
  const ctx = await actionCtx();
  if (!isConfigured("llm")) return { ok: false, error: "AI is not connected (ANTHROPIC_API_KEY)." };
  if (idea.trim().length < 10) return { ok: false, error: "Describe the audience, pain or idea (at least a sentence)." };
  try {
    const verified = await db
      .select()
      .from(schema.achievements)
      .where(and(eq(schema.achievements.workspaceId, ctx.ws.id), eq(schema.achievements.verified, true), eq(schema.achievements.consentConfirmed, true)));
    const today = todayIn(ctx.ws.timezone);
    const facts = await buildFacts(ctx.ws.id, addDays(today, -89), today);
    const brief = await runCreativeBrief({
      idea,
      lang: await getLang(),
      verifiedAchievements: verified.map((a) => ({ name: a.studentName, grade: a.grade, result: a.result })),
      pastCreatives: facts.creatives,
      igIdeas: facts.instagramIdeas,
    });
    const c = await insertCreative(ctx.ws.id, {
      title: brief.title, audience: brief.audience, pain: brief.pain, hypothesis: brief.hypothesis, keyIdea: brief.keyIdea,
      visualConcept: `${brief.visualConcept}\n\n${brief.basedOnData}`, createdBy: "ai", post: brief.post, story: brief.story,
      achievementIds: brief.usesAchievements ? verified.slice(0, 4).map((a) => a.id) : [],
    });
    await audit(ctx, "creative.ai_created", { id: c.id });
    revalidatePath("/creative");
    return { ok: true, data: { id: c.id } };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function saveVariant(variantId: number, config: unknown, asNewVersion: boolean): Promise<Result<{ id: number }>> {
  const ctx = await actionCtx();
  const row = await getVariant(ctx.ws.id, variantId);
  if (!row) return { ok: false, error: "Not found" };
  const parsed = parseConfig(config);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  if (parsed.config.format !== row.v.format) return { ok: false, error: "Format mismatch" };
  if (asNewVersion) {
    const latest = await db.query.creativeVariants.findFirst({
      where: and(eq(schema.creativeVariants.creativeId, row.c.id), eq(schema.creativeVariants.format, row.v.format)),
      orderBy: desc(schema.creativeVariants.version),
    });
    const [v] = await db
      .insert(schema.creativeVariants)
      .values({ creativeId: row.c.id, format: row.v.format, version: (latest?.version ?? 0) + 1, config: parsed.config as unknown as Record<string, unknown>, backgroundPrompt: row.v.backgroundPrompt })
      .returning();
    revalidatePath(`/creative/${row.c.id}`);
    return { ok: true, data: { id: v.id } };
  }
  await db.update(schema.creativeVariants).set({ config: parsed.config as unknown as Record<string, unknown> }).where(eq(schema.creativeVariants.id, variantId));
  if (row.c.status === "approved") await db.update(schema.creatives).set({ status: "draft", approvedAt: null, approvedBy: null }).where(eq(schema.creatives.id, row.c.id));
  revalidatePath(`/creative/${row.c.id}`);
  return { ok: true, data: { id: variantId } };
}

export async function generateVariantBackground(variantId: number, prompt: string): Promise<Result<{ assetId: number }>> {
  const ctx = await actionCtx();
  if (!isConfigured("image")) return { ok: false, error: "Image generation is not connected (OPENAI_API_KEY)." };
  const row = await getVariant(ctx.ws.id, variantId);
  if (!row) return { ok: false, error: "Not found" };
  try {
    const img = await generateBackground(prompt || row.v.backgroundPrompt || row.c.visualConcept, row.v.format);
    const [a] = await db
      .insert(schema.assets)
      .values({ workspaceId: ctx.ws.id, kind: "background", name: `AI bg TZ${row.c.number} ${row.v.format}`, mime: "image/png", width: img.width, height: img.height, data: img.data, source: "ai_generated" })
      .returning({ id: schema.assets.id });
    await db.update(schema.creativeVariants).set({ backgroundPrompt: prompt || row.v.backgroundPrompt }).where(eq(schema.creativeVariants.id, variantId));
    return { ok: true, data: { assetId: a.id } };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function setCreativeStatus(creativeId: number, status: "draft" | "approved" | "archived"): Promise<Result> {
  const ctx = await actionCtx();
  await db
    .update(schema.creatives)
    .set({ status, approvedBy: status === "approved" ? ctx.session.email : null, approvedAt: status === "approved" ? new Date() : null })
    .where(and(eq(schema.creatives.id, creativeId), eq(schema.creatives.workspaceId, ctx.ws.id)));
  await audit(ctx, `creative.${status}`, { creativeId });
  revalidatePath("/creative");
  revalidatePath(`/creative/${creativeId}`);
  return { ok: true };
}

const MAX_UPLOAD = 10 * 1024 * 1024;

export async function uploadAsset(form: FormData): Promise<Result<{ id: number }>> {
  const ctx = await actionCtx();
  const file = form.get("file");
  const kind = String(form.get("kind") ?? "photo") as "logo" | "photo" | "background" | "screenshot";
  const consent = form.get("consent") === "on";
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "No file" };
  if (file.size > MAX_UPLOAD) return { ok: false, error: "File is larger than 10 MB" };
  if (!["logo", "photo", "background", "screenshot"].includes(kind)) return { ok: false, error: "Bad kind" };
  try {
    const raw = Buffer.from(await file.arrayBuffer());
    // Re-encode: strips metadata (EXIF/GPS) and rejects non-images.
    const img = sharp(raw).rotate();
    const meta = await img.metadata();
    const keepAlpha = kind === "logo";
    const data = keepAlpha ? await img.png().toBuffer() : await img.resize({ width: 2000, withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
    const [a] = await db
      .insert(schema.assets)
      .values({
        workspaceId: ctx.ws.id, kind, name: file.name.slice(0, 200), mime: keepAlpha ? "image/png" : "image/jpeg",
        width: meta.width ?? null, height: meta.height ?? null, data, source: "upload",
        consentConfirmed: kind === "photo" ? consent : true,
        consentNote: kind === "photo" ? String(form.get("consentNote") ?? "") || null : null,
      })
      .returning({ id: schema.assets.id });
    await audit(ctx, "asset.uploaded", { id: a.id, kind, consent });
    revalidatePath("/creative", "layout");
    revalidatePath("/settings");
    return { ok: true, data: { id: a.id } };
  } catch {
    return { ok: false, error: "Could not read this image" };
  }
}

export async function saveAchievement(form: FormData): Promise<Result> {
  const ctx = await actionCtx();
  const g = (k: string) => String(form.get(k) ?? "").trim();
  if (!g("studentName") || !g("result")) return { ok: false, error: "Name and result are required" };
  await db.insert(schema.achievements).values({
    workspaceId: ctx.ws.id, studentName: g("studentName"), grade: g("grade") || null, school: g("school") || null, result: g("result"),
    photoAssetId: g("photoAssetId") ? Number(g("photoAssetId")) : null,
    verified: form.get("verified") === "on", consentConfirmed: form.get("consent") === "on", note: g("note") || null,
  });
  await audit(ctx, "achievement.saved", { name: g("studentName") });
  revalidatePath("/creative", "layout");
  return { ok: true };
}

export async function saveBrandKit(form: FormData): Promise<Result> {
  const ctx = await actionCtx();
  const g = (k: string) => String(form.get(k) ?? "").trim();
  const hex = (v: string, d: string) => (/^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
  const values = {
    workspaceId: ctx.ws.id, name: "Qanysh", brandName: g("brandName") || "Qanysh Olympiad Academy", tagline: g("tagline") || null, location: g("location") || null,
    colors: { primary: hex(g("primary"), "#2348c7"), secondary: hex(g("secondary"), "#0b1f4d"), accent: hex(g("accent"), "#ffc83d"), text: hex(g("text"), "#ffffff"), background: hex(g("background"), "#0b1f4d") },
    logoAssetId: g("logoAssetId") ? Number(g("logoAssetId")) : null,
  };
  const existing = await db.query.brandKits.findFirst({ where: eq(schema.brandKits.workspaceId, ctx.ws.id) });
  if (existing) await db.update(schema.brandKits).set(values).where(eq(schema.brandKits.id, existing.id));
  else await db.insert(schema.brandKits).values(values);
  revalidatePath("/settings");
  return { ok: true };
}
