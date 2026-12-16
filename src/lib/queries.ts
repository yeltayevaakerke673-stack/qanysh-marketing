import "server-only";
import { and, between, eq, gte, lte, sql, desc, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { derive, sumTotals, roas, conversionRate, ratio } from "./metrics";
import { addDays, daysBetween, eachDay } from "./dates";

const s = schema;
const num = (x: unknown) => Number(x ?? 0);

const insightSums = {
  spend: sql<string>`coalesce(sum(${s.adInsightsDaily.spend}),0)`,
  impressions: sql<string>`coalesce(sum(${s.adInsightsDaily.impressions}),0)`,
  reach: sql<string>`coalesce(sum(${s.adInsightsDaily.reach}),0)`,
  clicks: sql<string>`coalesce(sum(${s.adInsightsDaily.clicks}),0)`,
  leads: sql<string>`coalesce(sum(${s.adInsightsDaily.leads}),0)`,
  purchases: sql<string>`coalesce(sum(${s.adInsightsDaily.purchases}),0)`,
  purchaseValue: sql<string>`coalesce(sum(${s.adInsightsDaily.purchaseValue}),0)`,
};

const toTotals = (r: Record<keyof typeof insightSums, string>) => ({
  spend: num(r.spend),
  impressions: num(r.impressions),
  reach: num(r.reach),
  clicks: num(r.clicks),
  leads: num(r.leads),
  purchases: num(r.purchases),
  purchaseValue: num(r.purchaseValue),
});

const inRange = (wsId: number, from: string, to: string) =>
  and(eq(s.adInsightsDaily.workspaceId, wsId), between(s.adInsightsDaily.date, from, to));

export async function adTotals(wsId: number, from: string, to: string) {
  const [r] = await db.select(insightSums).from(s.adInsightsDaily).where(inRange(wsId, from, to));
  return derive(toTotals(r));
}

export async function hasAnyAdData(wsId: number) {
  const [r] = await db.select({ c: sql<string>`count(*)` }).from(s.adInsightsDaily).where(eq(s.adInsightsDaily.workspaceId, wsId));
  return num(r.c) > 0;
}

export async function dailySeries(wsId: number, from: string, to: string) {
  const rows = await db
    .select({ date: s.adInsightsDaily.date, ...insightSums })
    .from(s.adInsightsDaily)
    .where(inRange(wsId, from, to))
    .groupBy(s.adInsightsDaily.date);
  const leadRows = await db
    .select({
      date: sql<string>`to_char(${s.leads.createdAt} at time zone 'Asia/Almaty','YYYY-MM-DD')`,
      c: sql<string>`count(*)`,
    })
    .from(s.leads)
    .where(and(eq(s.leads.workspaceId, wsId), gte(s.leads.createdAt, new Date(`${from}T00:00:00+05:00`)), lte(s.leads.createdAt, new Date(`${to}T23:59:59+05:00`))))
    .groupBy(sql`1`);
  const saleRows = await db
    .select({
      date: sql<string>`to_char(${s.sales.soldAt} at time zone 'Asia/Almaty','YYYY-MM-DD')`,
      c: sql<string>`count(*)`,
      amount: sql<string>`coalesce(sum(${s.sales.amount}),0)`,
    })
    .from(s.sales)
    .where(salesWhere(wsId, from, to))
    .groupBy(sql`1`);
  const daily = await db.select().from(s.crmDaily).where(and(eq(s.crmDaily.workspaceId, wsId), between(s.crmDaily.date, from, to)));
  const dailyBy = new Map(daily.map((d) => [String(d.date), d]));
  const byDate = new Map(rows.map((r) => [r.date, toTotals(r)]));
  const leadsBy = new Map(leadRows.map((r) => [r.date, num(r.c)]));
  const salesBy = new Map(saleRows.map((r) => [r.date, { c: num(r.c), amount: num(r.amount) }]));
  return eachDay(from, to).map((date) => {
    const t = byDate.get(date);
    return {
      date,
      spend: t?.spend ?? 0,
      impressions: t?.impressions ?? 0,
      clicks: t?.clicks ?? 0,
      metaLeads: t?.leads ?? 0,
      crmLeads: (leadsBy.get(date) ?? 0) + (dailyBy.get(date)?.leads ?? 0),
      sales: (salesBy.get(date)?.c ?? 0) + (dailyBy.get(date)?.sales ?? 0),
      revenue: salesBy.get(date)?.amount ?? 0,
      cpl: t && t.leads > 0 ? t.spend / t.leads : null,
    };
  });
}

type Level = "campaign" | "adset" | "ad";

export type Entity = {
  metaId: string;
  name: string;
  status: string | null;
  effectiveStatus: string | null;
  dailyBudget: number | null;
  audienceLabel: string | null;
  objective: string | null;
  creativeId: number | null;
  thumbnailUrl: string | null;
  campaignMetaId: string | null;
  adsetMetaId: string | null;
};

const blank = { dailyBudget: null, audienceLabel: null, objective: null, creativeId: null, thumbnailUrl: null, campaignMetaId: null, adsetMetaId: null };

export async function entityRows(wsId: number, from: string, to: string, level: Level) {
  const key =
    level === "campaign" ? s.adInsightsDaily.campaignMetaId : level === "adset" ? s.adInsightsDaily.adsetMetaId : s.adInsightsDaily.adMetaId;
  const rows = await db.select({ metaId: key, ...insightSums }).from(s.adInsightsDaily).where(inRange(wsId, from, to)).groupBy(key);
  const metrics = new Map(rows.map((r) => [r.metaId, derive(toTotals(r))]));
  const m = (id: string) => metrics.get(id) ?? derive(sumTotals([]));
  const camps = await db.select().from(s.adCampaigns).where(eq(s.adCampaigns.workspaceId, wsId));

  if (level === "campaign") {
    return camps.map((e) => ({
      entity: { ...blank, metaId: e.metaId, name: e.name, status: e.status, effectiveStatus: e.effectiveStatus, dailyBudget: e.dailyBudget, objective: e.objective } as Entity,
      parentName: null as string | null,
      m: m(e.metaId),
    }));
  }
  const sets = await db.select().from(s.adSets).where(eq(s.adSets.workspaceId, wsId));
  if (level === "adset") {
    const cName = new Map(camps.map((c) => [c.metaId, c.name]));
    return sets.map((e) => ({
      entity: { ...blank, metaId: e.metaId, name: e.name, status: e.status, effectiveStatus: e.effectiveStatus, dailyBudget: e.dailyBudget, audienceLabel: e.audienceLabel, campaignMetaId: e.campaignMetaId } as Entity,
      parentName: cName.get(e.campaignMetaId) ?? null,
      m: m(e.metaId),
    }));
  }
  const ents = await db.select().from(s.ads).where(eq(s.ads.workspaceId, wsId));
  const sName = new Map(sets.map((c) => [c.metaId, c.name]));
  return ents.map((e) => ({
    entity: { ...blank, metaId: e.metaId, name: e.name, status: e.status, effectiveStatus: e.effectiveStatus, creativeId: e.creativeId, thumbnailUrl: e.thumbnailUrl, campaignMetaId: e.campaignMetaId, adsetMetaId: e.adsetMetaId } as Entity,
    parentName: sName.get(e.adsetMetaId) ?? null,
    m: m(e.metaId),
  }));
}

export async function breakdownRows(wsId: number, from: string, to: string, breakdown: "age" | "gender" | "publisher_platform") {
  const b = s.adInsightsBreakdowns;
  const rows = await db
    .select({
      value: b.value,
      spend: sql<string>`coalesce(sum(${b.spend}),0)`,
      impressions: sql<string>`coalesce(sum(${b.impressions}),0)`,
      clicks: sql<string>`coalesce(sum(${b.clicks}),0)`,
      leads: sql<string>`coalesce(sum(${b.leads}),0)`,
    })
    .from(b)
    .where(and(eq(b.workspaceId, wsId), eq(b.breakdown, breakdown), between(b.date, from, to)))
    .groupBy(b.value)
    .orderBy(b.value);
  return rows.map((r) => ({
    value: r.value,
    ...derive({ spend: num(r.spend), impressions: num(r.impressions), clicks: num(r.clicks), leads: num(r.leads) }),
  }));
}

/* ───────────── Sales / CRM ───────────── */

const tsFrom = (d: string) => new Date(`${d}T00:00:00+05:00`);
const tsTo = (d: string) => new Date(`${d}T23:59:59.999+05:00`);

function salesWhere(wsId: number, from: string, to: string) {
  return and(
    eq(s.sales.workspaceId, wsId),
    gte(s.sales.soldAt, tsFrom(from)),
    lte(s.sales.soldAt, tsTo(to)),
    inArray(s.sales.paymentStatus, ["paid", "partial"]),
  );
}

function lastDayOfMonth(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export async function crmTotals(wsId: number, from: string, to: string) {
  const [l] = await db
    .select({
      total: sql<string>`count(*)`,
      qualified: sql<string>`count(*) filter (where ${s.leads.qualified})`,
      contacted: sql<string>`count(*) filter (where ${s.leads.contacted})`,
      unknownAttr: sql<string>`count(*) filter (where ${s.leads.attribution} = 'unknown')`,
    })
    .from(s.leads)
    .where(and(eq(s.leads.workspaceId, wsId), gte(s.leads.createdAt, tsFrom(from)), lte(s.leads.createdAt, tsTo(to))));
  const [sa] = await db
    .select({
      count: sql<string>`count(*)`,
      revenue: sql<string>`coalesce(sum(${s.sales.amount}),0)`,
      attributedRevenue: sql<string>`coalesce(sum(${s.sales.amount}) filter (where ${s.leads.campaignMetaId} is not null),0)`,
      attributedCount: sql<string>`count(*) filter (where ${s.leads.campaignMetaId} is not null)`,
    })
    .from(s.sales)
    .leftJoin(s.leads, eq(s.sales.leadId, s.leads.id))
    .where(salesWhere(wsId, from, to));
  const [ex] = await db
    .select({ total: sql<string>`coalesce(sum(${s.expenses.amount}),0)`, c: sql<string>`count(*)` })
    .from(s.expenses)
    .where(and(eq(s.expenses.workspaceId, wsId), between(s.expenses.date, from, to)));
  const [anyLead] = await db.select({ c: sql<string>`count(*)` }).from(s.leads).where(eq(s.leads.workspaceId, wsId));
  const [anySale] = await db.select({ c: sql<string>`count(*)` }).from(s.sales).where(eq(s.sales.workspaceId, wsId));
  // Daily totals from the owner's sheet (unattributed).
  const [dd] = await db
    .select({
      days: sql<string>`count(*)`,
      leads: sql<string>`coalesce(sum(${s.crmDaily.leads}),0)`,
      qualified: sql<string>`coalesce(sum(coalesce(${s.crmDaily.qualified}, ${s.crmDaily.leads})),0)`,
      sales: sql<string>`coalesce(sum(${s.crmDaily.sales}),0)`,
    })
    .from(s.crmDaily)
    .where(and(eq(s.crmDaily.workspaceId, wsId), between(s.crmDaily.date, from, to)));
  const [anyDaily] = await db.select({ c: sql<string>`count(*)` }).from(s.crmDaily).where(eq(s.crmDaily.workspaceId, wsId));
  // Monthly sheet revenue counts only for calendar months fully inside the range.
  const months = await db.select().from(s.crmMonthly).where(eq(s.crmMonthly.workspaceId, wsId));
  const fullMonths = months.filter((m) => m.revenue != null && `${m.month}-01` >= from && lastDayOfMonth(m.month) <= to);
  const monthlyRevenue = fullMonths.reduce((acc, m) => acc + (m.revenue ?? 0), 0);
  const hasDaily = num(anyDaily.c) > 0;
  return {
    hasLeadSource: num(anyLead.c) > 0 || hasDaily,
    hasSalesSource: num(anySale.c) > 0 || hasDaily,
    leads: num(l.total) + num(dd.leads),
    qualified: num(l.qualified) + num(dd.qualified),
    contacted: num(l.contacted),
    unknownAttribution: num(l.unknownAttr) + num(dd.leads),
    sales: num(sa.count) + num(dd.sales),
    revenue: num(sa.revenue) + monthlyRevenue,
    revenueFromSheetMonths: fullMonths.map((m) => m.month),
    attributedRevenue: num(sa.attributedRevenue),
    attributedSales: num(sa.attributedCount),
    expenses: num(ex.total),
    expenseEntries: num(ex.c),
  };
}

/** Planned budget in the range: daily budgets of active campaigns/adsets × days. */
export async function plannedBudget(wsId: number, from: string, to: string) {
  const days = daysBetween(from, to);
  const camps = await db.select().from(s.adCampaigns).where(eq(s.adCampaigns.workspaceId, wsId));
  const sets = await db.select().from(s.adSets).where(eq(s.adSets.workspaceId, wsId));
  let total = 0;
  let known = false;
  for (const c of camps) {
    if (c.effectiveStatus !== "ACTIVE") continue;
    if (c.dailyBudget != null) {
      total += c.dailyBudget * days;
      known = true;
    } else {
      for (const a of sets.filter((x) => x.campaignMetaId === c.metaId && x.effectiveStatus === "ACTIVE")) {
        if (a.dailyBudget != null) {
          total += a.dailyBudget * days;
          known = true;
        }
      }
    }
  }
  return known ? total : null;
}

export async function overview(wsId: number, from: string, to: string) {
  const [ads, crm, budget, hasAds] = await Promise.all([
    adTotals(wsId, from, to),
    crmTotals(wsId, from, to),
    plannedBudget(wsId, from, to),
    hasAnyAdData(wsId),
  ]);
  const leadsForCpl = crm.hasLeadSource ? crm.leads : ads.leads;
  return {
    hasAds,
    ads,
    crm,
    budget,
    kpis: {
      budget,
      spend: hasAds ? ads.spend : null,
      leadsMeta: hasAds ? ads.leads : null,
      leadsCrm: crm.hasLeadSource ? crm.leads : null,
      qualified: crm.hasLeadSource ? crm.qualified : null,
      sales: crm.hasSalesSource ? crm.sales : null,
      conversion: crm.hasLeadSource && crm.hasSalesSource ? conversionRate(crm.sales, crm.leads) : null,
      cpl: hasAds ? ratio(ads.spend, leadsForCpl) : null,
      cps: hasAds && crm.hasSalesSource ? ratio(ads.spend, crm.sales) : null,
      revenue: crm.hasSalesSource ? crm.revenue : null,
      roas: hasAds && crm.attributedSales > 0 ? roas(crm.attributedRevenue, ads.spend) : null,
      profit: crm.hasSalesSource && crm.expenseEntries > 0 ? crm.revenue - ads.spend - crm.expenses : null,
    },
  };
}

export async function salesByCampaign(wsId: number, from: string, to: string) {
  const rows = await db
    .select({
      campaignMetaId: s.leads.campaignMetaId,
      sales: sql<string>`count(*)`,
      revenue: sql<string>`coalesce(sum(${s.sales.amount}),0)`,
    })
    .from(s.sales)
    .leftJoin(s.leads, eq(s.sales.leadId, s.leads.id))
    .where(salesWhere(wsId, from, to))
    .groupBy(s.leads.campaignMetaId);
  const camps = await db.select().from(s.adCampaigns).where(eq(s.adCampaigns.workspaceId, wsId));
  const spend = await entityRows(wsId, from, to, "campaign");
  const sp = new Map(spend.map((r) => [r.entity.metaId, r.m.spend]));
  const name = new Map(camps.map((c) => [c.metaId, c.name]));
  return rows
    .map((r) => ({
      campaignMetaId: r.campaignMetaId,
      name: r.campaignMetaId ? (name.get(r.campaignMetaId) ?? r.campaignMetaId) : null,
      sales: num(r.sales),
      revenue: num(r.revenue),
      spend: r.campaignMetaId ? (sp.get(r.campaignMetaId) ?? 0) : null,
      roas: r.campaignMetaId ? roas(num(r.revenue), sp.get(r.campaignMetaId) ?? 0) : null,
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

/** Creative performance: Meta metrics of linked ads + CRM leads/sales attributed to those ads. */
export async function creativePerformance(wsId: number, from: string, to: string) {
  const adRows = await entityRows(wsId, from, to, "ad");
  const linked = adRows.filter((r) => r.entity.creativeId != null);
  const sales = await db
    .select({ adMetaId: s.leads.adMetaId, creativeId: s.leads.creativeId, c: sql<string>`count(*)`, amount: sql<string>`coalesce(sum(${s.sales.amount}),0)` })
    .from(s.sales)
    .innerJoin(s.leads, eq(s.sales.leadId, s.leads.id))
    .where(salesWhere(wsId, from, to))
    .groupBy(s.leads.adMetaId, s.leads.creativeId);
  const byCreative = new Map<number, { spend: number; impressions: number; clicks: number; leads: number; sales: number; revenue: number; ads: string[] }>();
  for (const r of linked) {
    const ad = r.entity;
    const cur = byCreative.get(ad.creativeId!) ?? { spend: 0, impressions: 0, clicks: 0, leads: 0, sales: 0, revenue: 0, ads: [] };
    cur.spend += r.m.spend;
    cur.impressions += r.m.impressions;
    cur.clicks += r.m.clicks;
    cur.leads += r.m.leads;
    cur.ads.push(ad.metaId);
    byCreative.set(ad.creativeId!, cur);
  }
  const adToCreative = new Map(linked.map((r) => [r.entity.metaId, r.entity.creativeId!]));
  for (const sr of sales) {
    const cid = sr.creativeId ?? (sr.adMetaId ? adToCreative.get(sr.adMetaId) : undefined);
    if (cid == null) continue;
    const cur = byCreative.get(cid);
    if (!cur) continue;
    cur.sales += num(sr.c);
    cur.revenue += num(sr.amount);
  }
  return new Map(
    [...byCreative.entries()].map(([id, v]) => [
      id,
      { ...v, ...derive({ spend: v.spend, impressions: v.impressions, clicks: v.clicks, leads: v.leads }), roas: roas(v.revenue, v.spend) },
    ]),
  );
}

export async function lastSync(wsId: number, kind: string) {
  const r = await db.query.syncRuns.findFirst({
    where: and(eq(s.syncRuns.workspaceId, wsId), eq(s.syncRuns.kind, kind)),
    orderBy: desc(s.syncRuns.startedAt),
  });
  return r ?? null;
}

export async function progressCounts(wsId: number) {
  const c = async (q: Promise<{ c: string }[]>) => num((await q)[0]?.c);
  const [accounts, competitors, analyzed, hyps, creativesN, inAds, campaigns, leadsN, salesN, revenue] = await Promise.all([
    c(db.select({ c: sql<string>`count(*)` }).from(s.igAccounts).where(eq(s.igAccounts.workspaceId, wsId))),
    c(db.select({ c: sql<string>`count(*)` }).from(s.igAccounts).where(and(eq(s.igAccounts.workspaceId, wsId), sql`${s.igAccounts.category} <> 'own' and ${s.igAccounts.category} <> 'reference'`))),
    c(
      db
        .select({ c: sql<string>`count(distinct ${s.igAnalyses.accountId})` })
        .from(s.igAnalyses)
        .innerJoin(s.igAccounts, eq(s.igAnalyses.accountId, s.igAccounts.id))
        .where(eq(s.igAccounts.workspaceId, wsId)),
    ),
    c(db.select({ c: sql<string>`count(*)` }).from(s.hypotheses).where(eq(s.hypotheses.workspaceId, wsId))),
    c(db.select({ c: sql<string>`count(*)` }).from(s.creatives).where(eq(s.creatives.workspaceId, wsId))),
    c(db.select({ c: sql<string>`count(distinct ${s.ads.creativeId})` }).from(s.ads).where(and(eq(s.ads.workspaceId, wsId), sql`${s.ads.creativeId} is not null`))),
    c(db.select({ c: sql<string>`count(*)` }).from(s.adCampaigns).where(eq(s.adCampaigns.workspaceId, wsId))),
    c(db.select({ c: sql<string>`count(*)` }).from(s.leads).where(eq(s.leads.workspaceId, wsId))),
    c(db.select({ c: sql<string>`count(*)` }).from(s.sales).where(and(eq(s.sales.workspaceId, wsId), inArray(s.sales.paymentStatus, ["paid", "partial"])))),
    c(db.select({ c: sql<string>`coalesce(sum(${s.sales.amount}),0)` }).from(s.sales).where(and(eq(s.sales.workspaceId, wsId), inArray(s.sales.paymentStatus, ["paid", "partial"])))),
  ]);
  return { accounts, competitors, analyzed, hyps, creativesN, inAds, campaigns, leadsN, salesN, revenue };
}

/** Monthly time series for the progress page (last 6 months). */
export async function monthlyProgress(wsId: number, today: string) {
  const from = addDays(today, -180);
  const q = (table: string, col: string) =>
    db.execute<{ m: string; c: string }>(
      sql.raw(
        `select to_char(${col} at time zone 'Asia/Almaty','YYYY-MM') m, count(*) c from ${table} where workspace_id = ${Number(wsId)} and ${col} >= '${from}' group by 1 order by 1`,
      ),
    );
  const [cr, hy, le, sa] = await Promise.all([
    q("creatives", "created_at"),
    q("hypotheses", "created_at"),
    q("leads", "created_at"),
    q("sales", "sold_at"),
  ]);
  const months = new Set<string>();
  for (const r of [...cr.rows, ...hy.rows, ...le.rows, ...sa.rows]) months.add(r.m);
  const get = (rows: { m: string; c: string }[], m: string) => num(rows.find((r) => r.m === m)?.c);
  return [...months].sort().map((m) => ({
    month: m,
    creatives: get(cr.rows, m),
    hypotheses: get(hy.rows, m),
    leads: get(le.rows, m),
    sales: get(sa.rows, m),
  }));
}
