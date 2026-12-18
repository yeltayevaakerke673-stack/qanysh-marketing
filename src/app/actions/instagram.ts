"use server";
import { revalidatePath } from "next/cache";
import { and, desc, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { db, schema } from "@/db";
import { actionCtx, audit } from "@/lib/workspace";
import { isConfigured } from "@/lib/env";
import { errMsg } from "@/lib/sync";
import { getLang } from "@/lib/i18n-server";
import { fetchBusinessDiscovery, usernameFromUrl } from "@/lib/integrations/instagram";
import { runIgAnalysis } from "@/lib/ai/prompts";
import type { Result } from "./target";

type Category = (typeof schema.igAccounts.$inferInsert)["category"];
const CATS: Category[] = ["own", "competitor", "education_center", "olympiad_center", "kids_center", "reference"];

async function ownAccount(wsId: number, id: number) {
  return db.query.igAccounts.findFirst({ where: and(eq(schema.igAccounts.id, id), eq(schema.igAccounts.workspaceId, wsId)) });
}

export async function addIgAccounts(form: FormData): Promise<Result> {
  const ctx = await actionCtx();
  const category = String(form.get("category")) as Category;
  if (!CATS.includes(category)) return { ok: false, error: "Bad category" };
  const lines = String(form.get("urls") ?? "").split(/[\n,\s]+/).map((s) => s.trim()).filter(Boolean);
  const bad: string[] = [];
  let added = 0;
  for (const line of lines.slice(0, 30)) {
    const u = usernameFromUrl(line);
    if (!u) { bad.push(line); continue; }
    await db.insert(schema.igAccounts).values({ workspaceId: ctx.ws.id, username: u, url: `https://www.instagram.com/${u}/`, category }).onConflictDoNothing();
    added++;
  }
  revalidatePath("/instagram");
  return bad.length ? { ok: false, error: `Added ${added}. Not recognised: ${bad.join(", ")}` } : { ok: true };
}

export async function fetchIgAccount(id: number): Promise<Result> {
  const ctx = await actionCtx();
  if (ctx.ws.mode === "demo") return { ok: false, error: "DEMO: real Instagram requests are disabled in demo mode." };
  if (!isConfigured("instagram")) return { ok: false, error: "Instagram is not connected (META_ACCESS_TOKEN, META_IG_BUSINESS_ACCOUNT_ID)." };
  if (!(await ownAccount(ctx.ws.id, id))) return { ok: false, error: "Not found" };
  try {
    await fetchBusinessDiscovery(id);
    revalidatePath("/instagram", "layout");
    return { ok: true };
  } catch (e) {
    revalidatePath("/instagram", "layout");
    return { ok: false, error: `${errMsg(e)} — Business Discovery works only for public Business/Creator accounts. Upload screenshots instead.` };
  }
}

export async function uploadIgScreenshot(form: FormData): Promise<Result> {
  const ctx = await actionCtx();
  const id = Number(form.get("accountId"));
  if (!(await ownAccount(ctx.ws.id, id))) return { ok: false, error: "Not found" };
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 6);
  if (!files.length) return { ok: false, error: "No files" };
  for (const f of files) {
    if (f.size > 10 * 1024 * 1024) return { ok: false, error: `${f.name}: larger than 10 MB` };
    const data = await sharp(Buffer.from(await f.arrayBuffer())).rotate().resize({ width: 1400, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
    const [a] = await db.insert(schema.assets).values({ workspaceId: ctx.ws.id, kind: "screenshot", name: f.name.slice(0, 200), mime: "image/jpeg", data, source: "upload", consentConfirmed: true }).returning({ id: schema.assets.id });
    await db.insert(schema.igUploads).values({ accountId: id, assetId: a.id, note: String(form.get("note") ?? "") || null });
  }
  revalidatePath(`/instagram/${id}`);
  return { ok: true };
}

export async function analyzeIgAccount(id: number): Promise<Result> {
  const ctx = await actionCtx();
  if (!isConfigured("llm")) return { ok: false, error: "AI is not connected (ANTHROPIC_API_KEY)." };
  const acc = await ownAccount(ctx.ws.id, id);
  if (!acc) return { ok: false, error: "Not found" };
  const snap = await db.query.igSnapshots.findFirst({
    where: eq(schema.igSnapshots.accountId, id),
    orderBy: desc(schema.igSnapshots.fetchedAt),
  });
  const media = await db.select().from(schema.igMedia).where(eq(schema.igMedia.accountId, id)).orderBy(desc(schema.igMedia.timestamp)).limit(30);
  const uploads = await db
    .select({ data: schema.assets.data })
    .from(schema.igUploads)
    .innerJoin(schema.assets, eq(schema.igUploads.assetId, schema.assets.id))
    .where(eq(schema.igUploads.accountId, id))
    .limit(6);
  const hasProfile = snap && !snap.error;
  if (!hasProfile && media.length === 0 && uploads.length === 0) {
    return { ok: false, error: "No data yet: fetch public data or upload screenshots first." };
  }
  try {
    const result = await runIgAnalysis({
      lang: await getLang(),
      account: hasProfile
        ? { username: acc.username, category: acc.category, name: snap.name, biography: snap.biography, website: snap.website, followers: snap.followers, follows: snap.follows, mediaCount: snap.mediaCount, source: snap.source }
        : { username: acc.username, category: acc.category, note: "profile not available via API" },
      media: media.map((m) => ({ caption: m.caption, type: m.mediaType, product: m.productType, timestamp: m.timestamp, likes: m.likeCount, comments: m.commentsCount })),
      screenshots: uploads.map((u) => ({ mime: "image/jpeg" as const, data: u.data })),
    });
    const sources = [hasProfile ? snap.source : null, media.length ? "media_api" : null, uploads.length ? "screenshots" : null].filter(Boolean) as string[];
    await db.insert(schema.igAnalyses).values({ accountId: id, result: result as unknown as Record<string, unknown>, dataSources: sources });
    await audit(ctx, "ig.analyzed", { id });
    revalidatePath("/instagram", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function markIdeaAdopted(analysisId: number, delta: 1 | -1): Promise<Result> {
  const ctx = await actionCtx();
  const [row] = await db
    .select({ a: schema.igAnalyses })
    .from(schema.igAnalyses)
    .innerJoin(schema.igAccounts, eq(schema.igAnalyses.accountId, schema.igAccounts.id))
    .where(and(eq(schema.igAnalyses.id, analysisId), eq(schema.igAccounts.workspaceId, ctx.ws.id)));
  if (!row) return { ok: false, error: "Not found" };
  await db.update(schema.igAnalyses).set({ ideasAdopted: Math.max(0, row.a.ideasAdopted + delta) }).where(eq(schema.igAnalyses.id, analysisId));
  revalidatePath("/instagram", "layout");
  return { ok: true };
}

export async function deleteIgAccount(id: number): Promise<Result> {
  const ctx = await actionCtx();
  await db.delete(schema.igAccounts).where(and(eq(schema.igAccounts.id, id), eq(schema.igAccounts.workspaceId, ctx.ws.id)));
  revalidatePath("/instagram");
  return { ok: true };
}

export async function importIgCsv(form: FormData): Promise<Result> {
  const ctx = await actionCtx();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "No file" };
  if (file.size > 5 * 1024 * 1024) return { ok: false, error: "File is larger than 5 MB" };
  const { parseIgExport } = await import("@/lib/ig-export");
  const parsed = parseIgExport(await file.text());
  if (parsed.missingColumns.length)
    return { ok: false, error: `Not a Meta Business Suite Instagram export. Missing columns: ${parsed.missingColumns.join(", ")}` };
  if (!parsed.rows.length) return { ok: false, error: "No posts in the file" };
  const now = new Date();
  for (let i = 0; i < parsed.rows.length; i += 200) {
    const chunk = parsed.rows.slice(i, i + 200).map((r) => ({ workspaceId: ctx.ws.id, ...r, importedAt: now }));
    await db
      .insert(schema.igPostStats)
      .values(chunk)
      .onConflictDoUpdate({
        target: [schema.igPostStats.workspaceId, schema.igPostStats.postId],
        set: {
          username: sql`excluded.username`, caption: sql`excluded.caption`, postType: sql`excluded.post_type`,
          publishedAt: sql`excluded.published_at`, permalink: sql`excluded.permalink`, durationSec: sql`excluded.duration_sec`,
          views: sql`excluded.views`, reach: sql`excluded.reach`, likes: sql`excluded.likes`, shares: sql`excluded.shares`,
          follows: sql`excluded.follows`, comments: sql`excluded.comments`, saves: sql`excluded.saves`, importedAt: now,
        },
      });
  }
  await audit(ctx, "instagram.csv_imported", { posts: parsed.rows.length, skipped: parsed.skipped });
  revalidatePath("/instagram", "layout");
  return { ok: true, data: { posts: parsed.rows.length } };
}
