"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { actionCtx, audit } from "@/lib/workspace";
import { executeActionRequest, refreshEntityStatus, syncMeta, syncAdHistory } from "@/lib/integrations/meta";
import { isConfigured, NotConfiguredError } from "@/lib/env";
import { buildFacts } from "@/lib/ai/facts";
import { runTargetAnalysis } from "@/lib/ai/prompts";
import { getLang } from "@/lib/i18n-server";
import { runSync, errMsg } from "@/lib/sync";

export type Result<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };





export async function syncMetaAction(): Promise<Result<{ rows: number }>> {
  const ctx = await actionCtx();
  if (ctx.ws.mode === "demo") return { ok: false, error: "DEMO: real sync is disabled in demo mode." };
  if (!isConfigured("meta_ads")) return { ok: false, error: "Meta Ads is not connected (META_ACCESS_TOKEN, META_AD_ACCOUNT_ID)." };
  try {
    const rows = await runSync(ctx.ws.id, "meta_ads", async () => (await syncMeta(ctx.ws.id)).rows);
    revalidatePath("/", "layout");
    return { ok: true, data: { rows } };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function syncHistoryAction(): Promise<Result<{ rows: number }>> {
  const ctx = await actionCtx();
  if (ctx.ws.mode === "demo") return { ok: false, error: "DEMO: real sync is disabled in demo mode." };
  if (!isConfigured("meta_ads")) return { ok: false, error: "Meta Ads is not connected (META_ACCESS_TOKEN, META_AD_ACCOUNT_ID)." };
  try {
    const rows = await runSync(ctx.ws.id, "meta_history", async () => (await syncAdHistory(ctx.ws.id)).rows);
    revalidatePath("/creative/best");
    return { ok: true, data: { rows } };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

/** Owner (or AI) proposes an action. Nothing is sent to Meta here. */
export async function proposeAction(input: {
  level: "campaign" | "adset" | "ad";
  metaId: string;
  name: string;
  action: "pause" | "activate" | "set_daily_budget";
  newDailyBudget?: number | null;
  reason?: string;
  source?: "user" | "ai";
}): Promise<Result> {
  const ctx = await actionCtx();
  if (input.action === "set_daily_budget" && (input.level === "ad" || !input.newDailyBudget || input.newDailyBudget <= 0)) {
    return { ok: false, error: "Budget can be set only on a campaign or ad set, and must be > 0." };
  }
  await db.insert(schema.actionRequests).values({
    workspaceId: ctx.ws.id,
    source: input.source ?? "user",
    level: input.level,
    targetMetaId: input.metaId,
    targetName: input.name,
    action: input.action,
    newDailyBudget: input.action === "set_daily_budget" ? input.newDailyBudget : null,
    reason: input.reason ?? null,
  });
  await audit(ctx, "action.proposed", input);
  revalidatePath("/target");
  return { ok: true };
}

/**
 * The ONLY path that changes ads in Meta. Requires the owner to type the confirmation word,
 * re-checked on the server, and the request to still be pending.
 */
export async function decideAction(id: number, decision: "approve" | "reject", typedConfirmation: string): Promise<Result> {
  const ctx = await actionCtx();
  const req = await db.query.actionRequests.findFirst({
    where: and(eq(schema.actionRequests.id, id), eq(schema.actionRequests.workspaceId, ctx.ws.id)),
  });
  if (!req || req.status !== "pending") return { ok: false, error: "Request not found or already decided." };

  if (decision === "reject") {
    await db.update(schema.actionRequests).set({ status: "rejected", decidedBy: ctx.session.email, decidedAt: new Date() }).where(eq(schema.actionRequests.id, id));
    await audit(ctx, "action.rejected", { id });
    revalidatePath("/target");
    return { ok: true };
  }

  const expected = req.action === "set_daily_budget" ? String(Math.round(req.newDailyBudget ?? 0)) : "CONFIRM";
  if (typedConfirmation.trim().toUpperCase() !== expected) return { ok: false, error: `Type ${expected} to confirm.` };

  if (ctx.ws.mode === "demo") {
    await db
      .update(schema.actionRequests)
      .set({ status: "executed", decidedBy: ctx.session.email, decidedAt: new Date(), result: "DEMO: not sent to Meta" })
      .where(eq(schema.actionRequests.id, id));
    revalidatePath("/target");
    return { ok: true };
  }
  if (!isConfigured("meta_ads")) return { ok: false, error: "Meta Ads is not connected." };
  try {
    await executeActionRequest(req, ctx.ws.currency);
    await refreshEntityStatus(ctx.ws.id, req.level, req.targetMetaId, ctx.ws.currency);
    await db.update(schema.actionRequests).set({ status: "executed", decidedBy: ctx.session.email, decidedAt: new Date(), result: "ok" }).where(eq(schema.actionRequests.id, id));
    await audit(ctx, "action.executed", { id, action: req.action, target: req.targetMetaId, budget: req.newDailyBudget });
  } catch (e) {
    await db
      .update(schema.actionRequests)
      .set({ status: "failed", decidedBy: ctx.session.email, decidedAt: new Date(), result: errMsg(e).slice(0, 500) })
      .where(eq(schema.actionRequests.id, id));
    revalidatePath("/target");
    return { ok: false, error: errMsg(e) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function runTargetAnalystAction(from: string, to: string): Promise<Result<Awaited<ReturnType<typeof runTargetAnalysis>>>> {
  const ctx = await actionCtx();
  if (!isConfigured("llm")) return { ok: false, error: "AI is not connected (ANTHROPIC_API_KEY)." };
  try {
    const facts = await buildFacts(ctx.ws.id, from, to);
    if (!facts.dataAvailability.metaAds) return { ok: false, error: "No Meta Ads data for this period." };
    const lang = await getLang();
    const result = await runTargetAnalysis(facts, lang);
    // AI proposals are stored as pending requests. They still need the owner's typed confirmation.
    const validIds = new Set([...facts.campaigns, ...facts.adsets, ...facts.ads].map((x) => x.metaId));
    for (const p of result.proposals) {
      if (!validIds.has(p.metaId)) continue;
      if (p.action === "set_daily_budget" && (p.level === "ad" || !p.newDailyBudget || p.newDailyBudget <= 0)) continue;
      await db.insert(schema.actionRequests).values({
        workspaceId: ctx.ws.id, source: "ai", level: p.level, targetMetaId: p.metaId, targetName: p.name,
        action: p.action, newDailyBudget: p.action === "set_daily_budget" ? p.newDailyBudget : null, reason: p.reason,
      });
    }
    await audit(ctx, "ai.target_analysis", { from, to, proposals: result.proposals.length });
    revalidatePath("/target");
    return { ok: true, data: result };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function linkAdToCreative(adMetaId: string, creativeId: number | null): Promise<Result> {
  const ctx = await actionCtx();
  if (creativeId != null) {
    const c = await db.query.creatives.findFirst({ where: and(eq(schema.creatives.id, creativeId), eq(schema.creatives.workspaceId, ctx.ws.id)) });
    if (!c) return { ok: false, error: "Creative not found" };
    if (c.status === "draft" || c.status === "approved") {
      await db.update(schema.creatives).set({ status: "in_ads" }).where(eq(schema.creatives.id, creativeId));
    }
  }
  await db.update(schema.ads).set({ creativeId }).where(and(eq(schema.ads.workspaceId, ctx.ws.id), eq(schema.ads.metaId, adMetaId)));
  // Leads already attributed to this ad inherit the creative link.
  await db.update(schema.leads).set({ creativeId }).where(and(eq(schema.leads.workspaceId, ctx.ws.id), eq(schema.leads.adMetaId, adMetaId)));
  revalidatePath("/", "layout");
  return { ok: true };
}
