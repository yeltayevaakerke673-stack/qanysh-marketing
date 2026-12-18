import "server-only";
import { and, eq, like, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { env, requireConfigured } from "@/lib/env";
import { budgetFromMeta, budgetToMeta, leadsFromActions, purchasesFromActions } from "@/lib/metrics";
import { addDays, todayIn } from "@/lib/dates";

/**
 * Meta Marketing API client. Reads are automatic (cron / Sync button).
 * Writes (pause / activate / budget) are only called from executeActionRequest(),
 * which requires an approved action request created and confirmed by the owner in the UI.
 */
const GRAPH = "https://graph.facebook.com";

export class MetaApiError extends Error {
  constructor(message: string, public code?: number, public subcode?: number) {
    super(message);
  }
}

const actId = () => {
  const id = env.meta.adAccountId!;
  return id.startsWith("act_") ? id : `act_${id}`;
};

async function graph<T>(path: string, params: Record<string, string> = {}, method: "GET" | "POST" = "GET"): Promise<T> {
  requireConfigured("meta_ads");
  const url = new URL(`${GRAPH}/${env.meta.apiVersion}/${path}`);
  const body = new URLSearchParams(params);
  // Token goes in the Authorization header, never in logged URLs.
  const headers: Record<string, string> = { Authorization: `Bearer ${env.meta.accessToken}` };
  let res: Response;
  if (method === "GET") {
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    res = await fetch(url, { headers, cache: "no-store" });
  } else {
    res = await fetch(url, { method: "POST", headers, body, cache: "no-store" });
  }
  const json = (await res.json()) as T & { error?: { message: string; code?: number; error_subcode?: number } };
  if (!res.ok || json.error) {
    throw new MetaApiError(json.error?.message ?? `Meta API HTTP ${res.status}`, json.error?.code, json.error?.error_subcode);
  }
  return json;
}

async function paged<T>(path: string, params: Record<string, string>): Promise<T[]> {
  const out: T[] = [];
  let page = await graph<{ data: T[]; paging?: { next?: string; cursors?: { after?: string } } }>(path, { limit: "500", ...params });
  out.push(...page.data);
  let guard = 0;
  while (page.paging?.next && page.paging.cursors?.after && guard++ < 200) {
    page = await graph(path, { limit: "500", ...params, after: page.paging.cursors.after });
    out.push(...page.data);
  }
  return out;
}

type Action = { action_type: string; value: string };
type InsightRow = {
  date_start: string;
  campaign_id: string;
  adset_id: string;
  ad_id: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  clicks?: string;
  inline_link_clicks?: string;
  actions?: Action[];
  action_values?: Action[];
};

export async function getAccountCurrency(): Promise<string> {
  const r = await graph<{ currency: string }>(actId(), { fields: "currency" });
  return r.currency;
}

const audienceLabel = (t: Record<string, unknown> | undefined) => {
  if (!t) return null;
  const parts: string[] = [];
  if (t.age_min || t.age_max) parts.push(`${t.age_min ?? "?"}–${t.age_max ?? "?"}`);
  const g = t.genders as number[] | undefined;
  if (g?.length === 1) parts.push(g[0] === 1 ? "M" : "F");
  const geo = t.geo_locations as { cities?: { name: string; radius?: number }[]; custom_locations?: unknown[] } | undefined;
  if (geo?.cities?.length) parts.push(geo.cities.map((c) => c.name + (c.radius ? ` +${c.radius}km` : "")).join(", "));
  if (geo?.custom_locations?.length) parts.push(`${geo.custom_locations.length} pin(s)`);
  const interests = (t.flexible_spec as { interests?: { name: string }[] }[] | undefined)?.flatMap((f) => f.interests ?? []);
  if (interests?.length) parts.push(interests.slice(0, 3).map((i) => i.name).join(", "));
  return parts.join(" · ") || null;
};

/** Full sync: structure (campaigns, adsets, ads) + daily ad-level insights + adset breakdowns. */
export async function syncMeta(workspaceId: number, days = 35): Promise<{ rows: number }> {
  const currency = await getAccountCurrency();
  await db.update(schema.workspaces).set({ currency }).where(eq(schema.workspaces.id, workspaceId));
  // Real Meta data replaces the owner's hand-typed sheet totals.
  await db.delete(schema.adInsightsDaily).where(and(eq(schema.adInsightsDaily.workspaceId, workspaceId), like(schema.adInsightsDaily.adMetaId, "sheet:%")));
  await db.delete(schema.adCampaigns).where(and(eq(schema.adCampaigns.workspaceId, workspaceId), like(schema.adCampaigns.metaId, "sheet:%")));

  const campaigns = await paged<Record<string, string>>(`${actId()}/campaigns`, {
    fields: "id,name,objective,status,effective_status,daily_budget,lifetime_budget,created_time",
  });
  for (const c of campaigns) {
    const v = {
      workspaceId,
      metaId: c.id,
      name: c.name,
      objective: c.objective,
      status: c.status,
      effectiveStatus: c.effective_status,
      dailyBudget: budgetFromMeta(c.daily_budget, currency),
      lifetimeBudget: budgetFromMeta(c.lifetime_budget, currency),
      createdTime: c.created_time ? new Date(c.created_time) : null,
      updatedAt: new Date(),
    };
    await db.insert(schema.adCampaigns).values(v).onConflictDoUpdate({ target: [schema.adCampaigns.workspaceId, schema.adCampaigns.metaId], set: v });
  }

  const adsets = await paged<Record<string, unknown>>(`${actId()}/adsets`, {
    fields: "id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,optimization_goal,targeting",
  });
  for (const a of adsets) {
    const targeting = a.targeting as Record<string, unknown> | undefined;
    const v = {
      workspaceId,
      metaId: String(a.id),
      campaignMetaId: String(a.campaign_id),
      name: String(a.name),
      status: a.status as string,
      effectiveStatus: a.effective_status as string,
      dailyBudget: budgetFromMeta(a.daily_budget as string, currency),
      lifetimeBudget: budgetFromMeta(a.lifetime_budget as string, currency),
      optimizationGoal: a.optimization_goal as string,
      targeting: targeting ?? null,
      audienceLabel: audienceLabel(targeting),
      updatedAt: new Date(),
    };
    await db.insert(schema.adSets).values(v).onConflictDoUpdate({ target: [schema.adSets.workspaceId, schema.adSets.metaId], set: v });
  }

  const adsList = await paged<Record<string, unknown>>(`${actId()}/ads`, {
    fields: "id,name,adset_id,campaign_id,status,effective_status,creative.thumbnail_width(600).thumbnail_height(600){id,thumbnail_url,image_url}",
  });
  for (const a of adsList) {
    const cr = a.creative as { id?: string; thumbnail_url?: string; image_url?: string } | undefined;
    const v = {
      workspaceId,
      metaId: String(a.id),
      adsetMetaId: String(a.adset_id),
      campaignMetaId: String(a.campaign_id),
      name: String(a.name),
      status: a.status as string,
      effectiveStatus: a.effective_status as string,
      metaCreativeId: cr?.id ?? null,
      // Full image for image ads, 600px preview for video/carousel ads. Meta CDN links expire; every sync refreshes them.
      thumbnailUrl: cr?.image_url ?? cr?.thumbnail_url ?? null,
      updatedAt: new Date(),
    };
    // creativeId (link to Creative Studio) is user-managed and must not be overwritten by sync.
    await db.insert(schema.ads).values(v).onConflictDoUpdate({ target: [schema.ads.workspaceId, schema.ads.metaId], set: v });
  }

  const until = todayIn("Asia/Almaty");
  const since = addDays(until, -(days - 1));
  const insights = await paged<InsightRow>(`${actId()}/insights`, {
    level: "ad",
    time_increment: "1",
    time_range: JSON.stringify({ since, until }),
    fields: "campaign_id,adset_id,ad_id,spend,impressions,reach,clicks,inline_link_clicks,actions,action_values",
  });
  let rows = 0;
  for (const r of insights) {
    const purchaseValue = (() => {
      const av = r.action_values;
      if (!av) return 0;
      const p = av.find((x) => x.action_type === "purchase") ?? av.find((x) => x.action_type === "offsite_conversion.fb_pixel_purchase");
      return Number(p?.value ?? 0);
    })();
    const v = {
      workspaceId,
      date: r.date_start,
      adMetaId: r.ad_id,
      adsetMetaId: r.adset_id,
      campaignMetaId: r.campaign_id,
      spend: Number(r.spend ?? 0),
      impressions: Number(r.impressions ?? 0),
      reach: Number(r.reach ?? 0),
      clicks: Number(r.clicks ?? 0),
      linkClicks: Number(r.inline_link_clicks ?? 0),
      leads: leadsFromActions(r.actions),
      purchases: purchasesFromActions(r.actions),
      purchaseValue,
      raw: { actions: r.actions ?? [], action_values: r.action_values ?? [] },
    };
    await db
      .insert(schema.adInsightsDaily)
      .values(v)
      .onConflictDoUpdate({ target: [schema.adInsightsDaily.workspaceId, schema.adInsightsDaily.date, schema.adInsightsDaily.adMetaId], set: v });
    rows++;
  }

  for (const breakdown of ["age", "gender", "publisher_platform"] as const) {
    const br = await paged<InsightRow & Record<string, string>>(`${actId()}/insights`, {
      level: "adset",
      time_increment: "1",
      breakdowns: breakdown,
      time_range: JSON.stringify({ since, until }),
      fields: "adset_id,spend,impressions,clicks,actions",
    });
    for (const r of br) {
      const v = {
        workspaceId,
        date: r.date_start,
        adsetMetaId: r.adset_id,
        breakdown,
        value: String(r[breakdown] ?? "unknown"),
        spend: Number(r.spend ?? 0),
        impressions: Number(r.impressions ?? 0),
        clicks: Number(r.clicks ?? 0),
        leads: leadsFromActions(r.actions),
      };
      await db
        .insert(schema.adInsightsBreakdowns)
        .values(v)
        .onConflictDoUpdate({
          target: [
            schema.adInsightsBreakdowns.workspaceId,
            schema.adInsightsBreakdowns.date,
            schema.adInsightsBreakdowns.adsetMetaId,
            schema.adInsightsBreakdowns.breakdown,
            schema.adInsightsBreakdowns.value,
          ],
          set: v,
        });
    }
  }
  return { rows };
}

/**
 * Execute an action request that the owner has explicitly confirmed.
 * Never call this from AI code paths.
 */
export async function executeActionRequest(req: typeof schema.actionRequests.$inferSelect, currency: string) {
  if (req.action === "pause") return graph(req.targetMetaId, { status: "PAUSED" }, "POST");
  if (req.action === "activate") return graph(req.targetMetaId, { status: "ACTIVE" }, "POST");
  if (req.action === "set_daily_budget") {
    if (req.level === "ad") throw new Error("Ads have no budget; change it on the ad set or campaign.");
    if (req.newDailyBudget == null || req.newDailyBudget <= 0) throw new Error("Invalid budget");
    return graph(req.targetMetaId, { daily_budget: String(budgetToMeta(req.newDailyBudget, currency)) }, "POST");
  }
  throw new Error("Unknown action");
}

/** After an executed action, refresh the local status of the entity. */
export async function refreshEntityStatus(workspaceId: number, level: "campaign" | "adset" | "ad", metaId: string, currency: string) {
  const r = await graph<Record<string, string>>(metaId, {
    fields: level === "ad" ? "status,effective_status" : "status,effective_status,daily_budget",
  });
  const table = level === "campaign" ? schema.adCampaigns : level === "adset" ? schema.adSets : schema.ads;
  const set: Record<string, unknown> = { status: r.status, effectiveStatus: r.effective_status, updatedAt: new Date() };
  if (level !== "ad") set.dailyBudget = budgetFromMeta(r.daily_budget, currency);
  await db.update(table).set(set).where(and(eq(table.workspaceId, workspaceId), eq(table.metaId, metaId)));
}


type HistoryRow = {
  ad_id: string;
  ad_name?: string;
  campaign_name?: string;
  adset_name?: string;
  date_start?: string;
  date_stop?: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  actions?: Action[];
};
type CreativeInfo = { creative?: { object_type?: string; image_url?: string; thumbnail_url?: string; title?: string; body?: string } };
const CREATIVE_FIELDS = "creative.thumbnail_width(600).thumbnail_height(600){object_type,image_url,thumbnail_url,title,body}";

/** Creative image + text for many ads; ads Meta no longer returns (deleted) are skipped. */
/** Runs fn over items with at most `limit` in flight. */
async function pool<T>(items: T[], limit: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

async function creativesFor(ids: string[]): Promise<Map<string, CreativeInfo["creative"]>> {
  const out = new Map<string, CreativeInfo["creative"]>();
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));
  const failed: string[] = [];
  await pool(chunks, 4, async (chunk) => {
    try {
      const r = await graph<Record<string, CreativeInfo>>("", { ids: chunk.join(","), fields: CREATIVE_FIELDS });
      for (const [id, v] of Object.entries(r)) out.set(id, v.creative);
    } catch {
      failed.push(...chunk);
    }
  });
  // A batch fails as a whole when one ad in it is deleted; retry those ads one by one, in parallel.
  await pool(failed, 10, async (id) => {
    try {
      const v = await graph<CreativeInfo>(id, { fields: CREATIVE_FIELDS });
      out.set(id, v.creative);
    } catch {
      /* ad deleted or not accessible: keep numbers, no image */
    }
  });
  return out;
}

/** All-time totals per ad (Meta keeps up to 37 months), with creative image and text. Read-only. */
export async function syncAdHistory(workspaceId: number): Promise<{ rows: number }> {
  const rows = await paged<HistoryRow>(`${actId()}/insights`, {
    level: "ad",
    date_preset: "maximum",
    fields: "ad_id,ad_name,campaign_name,adset_name,spend,impressions,clicks,actions",
  });
  const creatives = await creativesFor(rows.map((r) => r.ad_id));
  const now = new Date();
  const values = rows.map((r) => {
    const cr = creatives.get(r.ad_id);
    return {
      workspaceId,
      adMetaId: r.ad_id,
      name: r.ad_name ?? r.ad_id,
      campaignName: r.campaign_name ?? null,
      adsetName: r.adset_name ?? null,
      objectType: cr?.object_type ?? null,
      imageUrl: cr?.image_url ?? cr?.thumbnail_url ?? null,
      title: cr?.title ?? null,
      body: cr?.body ?? null,
      dateStart: r.date_start ?? null,
      dateStop: r.date_stop ?? null,
      spend: Number(r.spend ?? 0),
      impressions: Number(r.impressions ?? 0),
      clicks: Number(r.clicks ?? 0),
      leads: leadsFromActions(r.actions),
      updatedAt: now,
    };
  });
  const ex = (c: string) => sql.raw(`excluded.${c}`);
  for (let i = 0; i < values.length; i += 200) {
    await db
      .insert(schema.adHistory)
      .values(values.slice(i, i + 200))
      .onConflictDoUpdate({
        target: [schema.adHistory.workspaceId, schema.adHistory.adMetaId],
        set: {
          name: ex("name"), campaignName: ex("campaign_name"), adsetName: ex("adset_name"), objectType: ex("object_type"),
          imageUrl: ex("image_url"), title: ex("title"), body: ex("body"), dateStart: ex("date_start"), dateStop: ex("date_stop"),
          spend: ex("spend"), impressions: ex("impressions"), clicks: ex("clicks"), leads: ex("leads"), updatedAt: ex("updated_at"),
        },
      });
  }
  return { rows: rows.length };
}
