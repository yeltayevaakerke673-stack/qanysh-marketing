import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { overview, entityRows, salesByCampaign, creativePerformance, breakdownRows, progressCounts } from "@/lib/queries";
import { classifyAd } from "@/lib/metrics";

const r2 = (v: number | null | undefined) => (v == null ? null : Math.round(v * 100) / 100);

/** Collects only real, computed numbers for the AI. Nothing here is estimated. */
export async function buildFacts(wsId: number, from: string, to: string) {
  const [ov, camps, adsets, ads, byCamp, perf, ages, genders, platforms, progress] = await Promise.all([
    overview(wsId, from, to),
    entityRows(wsId, from, to, "campaign"),
    entityRows(wsId, from, to, "adset"),
    entityRows(wsId, from, to, "ad"),
    salesByCampaign(wsId, from, to),
    creativePerformance(wsId, from, to),
    breakdownRows(wsId, from, to, "age"),
    breakdownRows(wsId, from, to, "gender"),
    breakdownRows(wsId, from, to, "publisher_platform"),
    progressCounts(wsId),
  ]);
  const ws = await db.query.workspaces.findFirst({ where: eq(schema.workspaces.id, wsId) });
  const baseline = { cpl: ov.ads.cpl, ctr: ov.ads.ctr };
  const creativeIds = [...perf.keys()];
  const creativeRows = creativeIds.length
    ? await db.select().from(schema.creatives).where(inArray(schema.creatives.id, creativeIds))
    : [];
  const igIdeas = await db
    .select({ username: schema.igAccounts.username, result: schema.igAnalyses.result })
    .from(schema.igAnalyses)
    .innerJoin(schema.igAccounts, eq(schema.igAnalyses.accountId, schema.igAccounts.id))
    .where(eq(schema.igAccounts.workspaceId, wsId))
    .orderBy(desc(schema.igAnalyses.createdAt))
    .limit(5);

  return {
    period: { from, to },
    currency: ws?.currency ?? "KZT",
    dataAvailability: {
      metaAds: ov.hasAds,
      leadsFromSheetsOrCrm: ov.crm.hasLeadSource,
      salesFromSheetsOrCrm: ov.crm.hasSalesSource,
      expensesEntered: ov.crm.expenseEntries > 0,
    },
    kpis: Object.fromEntries(Object.entries(ov.kpis).map(([k, v]) => [k, r2(v)])),
    adTotals: { impressions: ov.ads.impressions, clicks: ov.ads.clicks, ctr: r2(ov.ads.ctr), cpc: r2(ov.ads.cpc), cpm: r2(ov.ads.cpm), metaLeads: ov.ads.leads },
    funnel: { leads: ov.crm.leads, qualified: ov.crm.qualified, contacted: ov.crm.contacted, sales: ov.crm.sales, unknownAttributionLeads: ov.crm.unknownAttribution },
    campaigns: camps.map((c) => ({
      metaId: c.entity.metaId, name: c.entity.name, status: c.entity.effectiveStatus, dailyBudget: c.entity.dailyBudget,
      spend: r2(c.m.spend), impressions: c.m.impressions, clicks: c.m.clicks, ctr: r2(c.m.ctr), leads: c.m.leads, cpl: r2(c.m.cpl),
    })),
    adsets: adsets.map((a) => ({
      metaId: a.entity.metaId, name: a.entity.name, campaign: a.parentName, status: a.entity.effectiveStatus,
      audience: a.entity.audienceLabel, dailyBudget: a.entity.dailyBudget,
      spend: r2(a.m.spend), ctr: r2(a.m.ctr), leads: a.m.leads, cpl: r2(a.m.cpl),
    })),
    ads: ads.map((a) => ({
      metaId: a.entity.metaId, name: a.entity.name, adset: a.parentName, status: a.entity.effectiveStatus,
      spend: r2(a.m.spend), impressions: a.m.impressions, ctr: r2(a.m.ctr), leads: a.m.leads, cpl: r2(a.m.cpl),
      ruleVerdict: classifyAd(a.m, baseline),
    })),
    salesByCampaign: byCamp.map((s) => ({ campaign: s.name ?? "UNKNOWN_ATTRIBUTION", sales: s.sales, revenue: s.revenue, roas: r2(s.roas) })),
    creatives: creativeRows.map((c) => {
      const p = perf.get(c.id)!;
      return { number: c.number, title: c.title, audience: c.audience, pain: c.pain, hypothesis: c.hypothesis, headline: c.copy.headline,
        spend: r2(p.spend), ctr: r2(p.ctr), leads: p.leads, cpl: r2(p.cpl), sales: p.sales, revenue: p.revenue, roas: r2(p.roas) };
    }),
    audienceBreakdowns: {
      age: ages.map((x) => ({ value: x.value, spend: r2(x.spend), leads: x.leads, cpl: r2(x.cpl), ctr: r2(x.ctr) })),
      gender: genders.map((x) => ({ value: x.value, spend: r2(x.spend), leads: x.leads, cpl: r2(x.cpl), ctr: r2(x.ctr) })),
      platform: platforms.map((x) => ({ value: x.value, spend: r2(x.spend), leads: x.leads, cpl: r2(x.cpl), ctr: r2(x.ctr) })),
    },
    marketingProgress: progress,
    instagramIdeas: igIdeas.map((i) => ({ account: i.username, ideas: (i.result as { ideas?: unknown }).ideas ?? [] })),
  };
}

export type Facts = Awaited<ReturnType<typeof buildFacts>>;
