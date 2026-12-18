import "server-only";
import { and, between, desc, eq, gt, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { adTotals, entityRows, hasAnyAdData } from "./queries";
import { classifyAd } from "./metrics";
import { addDays, todayIn } from "./dates";
import { integrationStatus } from "./env";
import { findProblems, type ProblemInput } from "./problems";

const num = (x: unknown) => Number(x ?? 0);

async function sheetSums(wsId: number, from: string, to: string) {
  const [r] = await db
    .select({ leads: sql<string>`coalesce(sum(${s.crmDaily.leads}),0)`, sales: sql<string>`coalesce(sum(${s.crmDaily.sales}),0)` })
    .from(s.crmDaily)
    .where(and(eq(s.crmDaily.workspaceId, wsId), between(s.crmDaily.date, from, to)));
  return { leads: num(r.leads), sales: num(r.sales) };
}

/** Collects the last 7/30-day numbers from the database and runs the rule set. */
export async function loadProblems(ws: { id: number; timezone: string }, money: ProblemInput["money"], fmtAt: (d: Date) => string) {
  const today = todayIn(ws.timezone);
  const c7 = { from: addDays(today, -6), to: today };
  const p7 = { from: addDays(today, -13), to: addDays(today, -7) };

  const status = integrationStatus();
  const configured = (k: string) => status.find((x) => x.key === k)?.configured ?? false;

  const [hasAds, curT, prevT, curAds, prevAds, camps] = await Promise.all([
    hasAnyAdData(ws.id),
    adTotals(ws.id, c7.from, c7.to),
    adTotals(ws.id, p7.from, p7.to),
    entityRows(ws.id, c7.from, c7.to, "ad"),
    entityRows(ws.id, p7.from, p7.to, "ad"),
    db.select({ c: sql<string>`count(*)` }).from(s.adCampaigns).where(and(eq(s.adCampaigns.workspaceId, ws.id), eq(s.adCampaigns.effectiveStatus, "ACTIVE"))),
  ]);

  // Spend on the two full days before today (today is still running).
  const spendDays = await db
    .select({ date: s.adInsightsDaily.date, spend: sql<string>`coalesce(sum(${s.adInsightsDaily.spend}),0)` })
    .from(s.adInsightsDaily)
    .where(and(eq(s.adInsightsDaily.workspaceId, ws.id), between(s.adInsightsDaily.date, addDays(today, -2), addDays(today, -1))))
    .groupBy(s.adInsightsDaily.date);
  const spendBy = new Map(spendDays.map((d) => [String(d.date), num(d.spend)]));
  const lastDaysSpend = [addDays(today, -2), addDays(today, -1)].map((d) => spendBy.get(d) ?? 0);

  const prevBy = new Map(prevAds.map((a) => [a.entity.metaId, a.m]));
  const baseline = { cpl: curT.cpl, ctr: curT.ctr };
  const adRows = curAds
    .filter((a) => !a.entity.metaId.startsWith("sheet:"))
    .map((a) => {
      const p = prevBy.get(a.entity.metaId);
      return {
        name: a.entity.name,
        active: a.entity.effectiveStatus === "ACTIVE",
        verdict: a.m.impressions > 0 ? classifyAd(a.m, baseline).verdict : null,
        cur: { spend: a.m.spend, impressions: a.m.impressions, clicks: a.m.clicks, leads: a.m.leads },
        prev: p ? { spend: p.spend, impressions: p.impressions, clicks: p.clicks, leads: p.leads } : { spend: 0, impressions: 0, clicks: 0, leads: 0 },
      };
    });

  const [anyDaily] = await db.select({ c: sql<string>`count(*)` }).from(s.crmDaily).where(eq(s.crmDaily.workspaceId, ws.id));
  let sheet: ProblemInput["sheet"] = null;
  if (num(anyDaily.c) > 0) {
    const [cur, prev, last7, [lastRow]] = await Promise.all([
      sheetSums(ws.id, addDays(today, -29), today),
      sheetSums(ws.id, addDays(today, -59), addDays(today, -30)),
      sheetSums(ws.id, c7.from, c7.to),
      db
        .select({ date: s.crmDaily.date })
        .from(s.crmDaily)
        .where(and(eq(s.crmDaily.workspaceId, ws.id), or(gt(s.crmDaily.leads, 0), gt(s.crmDaily.sales, 0))))
        .orderBy(desc(s.crmDaily.date))
        .limit(1),
    ]);
    sheet = { cur, prev, lastFilledDate: lastRow ? String(lastRow.date) : null, leads7: last7.leads };
  }

  const syncErrors: ProblemInput["syncErrors"] = [];
  for (const kind of ["meta_ads", "sheet_daily"]) {
    if (!configured(kind)) continue;
    const last = await db.query.syncRuns.findFirst({
      where: and(eq(s.syncRuns.workspaceId, ws.id), eq(s.syncRuns.kind, kind)),
      orderBy: desc(s.syncRuns.startedAt),
    });
    if (last?.status === "error") syncErrors.push({ kind, message: (last.message ?? "").slice(0, 200), at: fmtAt(last.startedAt) });
  }

  const input: ProblemInput = {
    today,
    ads: hasAds ? { cur: curT, prev: prevT } : null,
    lastDaysSpend: hasAds ? lastDaysSpend : [],
    activeCampaigns: num(camps[0]?.c),
    adRows,
    sheet,
    syncErrors,
    notConnected: ["meta_ads", "sheet_daily", "instagram"].filter((k) => !configured(k)),
    money,
  };
  return findProblems(input);
}
