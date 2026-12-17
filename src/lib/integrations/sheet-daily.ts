import "server-only";
import { db, schema } from "@/db";
import { and, desc, eq } from "drizzle-orm";
import { runSync } from "@/lib/sync";
import { env, requireConfigured, isConfigured } from "@/lib/env";
import { parseCsv } from "@/lib/csv";
import { todayIn } from "@/lib/dates";

/**
 * Reads the owner's link-shared Google Sheet as CSV (no API key):
 * - daily tab ("Продажа ..."): Дата | Лид в CRM | Таргет | Успешно | … | Не целевой | Спам | Дубль | Другой город | Вакансия
 * - monthly tab ("Деректер"): Ай | Жоба | … | Сатылым саны | Сатылым сомасы, ₸
 * These are totals, so leads/sales cannot be attributed to a campaign or creative ("unknown").
 */
const NOT_TARGET = ["не целевой", "спам", "дубль", "другой город", "вакансия"];
const KZ_MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
const RU_MONTHS = ["январ", "феврал", "март", "апрел", "ма", "июн", "июл", "август", "сентябр", "октябр", "ноябр", "декабр"];

async function fetchCsv(gid: string): Promise<string[][]> {
  const url = `https://docs.google.com/spreadsheets/d/${env.google.sheetId}/export?format=csv&gid=${encodeURIComponent(gid)}`;
  const res = await fetch(url, { cache: "no-store", redirect: "follow" });
  const text = await res.text();
  if (!res.ok || text.trimStart().startsWith("<")) {
    throw new Error("Google Sheet is not readable by link. Share it as «Anyone with the link: Viewer».");
  }
  return parseCsv(text);
}

const n = (v?: string) => {
  const c = (v ?? "").replace(/[^\d-]/g, "");
  return c === "" || c === "-" ? null : Number(c);
};

/** "14.11" or "14.11.2026" → YYYY-MM-DD. Without a year: the latest such date that is not in the future (Almaty). */
export function sheetDayToIso(v: string, today: string): string | null {
  const m = v.trim().match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/);
  if (!m) return null;
  const d = m[1].padStart(2, "0"), mo = m[2].padStart(2, "0");
  if (Number(mo) < 1 || Number(mo) > 12 || Number(d) < 1 || Number(d) > 31) return null;
  if (m[3]) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${mo}-${d}`;
  const y = Number(today.slice(0, 4));
  const cand = `${y}-${mo}-${d}`;
  return cand <= today ? cand : `${y - 1}-${mo}-${d}`;
}

/** "Қараша 2026" / "Ноябрь 2026" → "2026-11". */
export function monthLabelToIso(v: string): string | null {
  const m = v.trim().toLowerCase().match(/^(\S+)\s+(\d{4})$/);
  if (!m) return null;
  let idx = KZ_MONTHS.indexOf(m[1]);
  if (idx < 0) idx = ruMonthIndex(m[1]);
  return idx < 0 ? null : `${m[2]}-${String(idx + 1).padStart(2, "0")}`;
}

function ruMonthIndex(word: string): number {
  const w = word.toLowerCase();
  return RU_MONTHS.findIndex((p, i) => (i === 4 ? w === "май" || w === "мая" : w.startsWith(p)));
}

/** "$1 242", "₸4 664,89", "1,05%" → number; empty → null. */
export function parseLocaleNumber(v?: string): number | null {
  const c = (v ?? "").replace(/[\s\u00a0\u202f$₸%]/g, "").replace(",", ".");
  if (!/\d/.test(c)) return null;
  const x = Number(c.replace(/[^\d.-]/g, ""));
  return Number.isFinite(x) ? x : null;
}

export type SheetAdDay = { date: string; spend: number; impressions: number; clicks: number; leads: number };

/**
 * "Таргет&Продажа" tab: one block per project, dates across columns.
 * Row 0: "Канал: Астана" … "Ай:" "Желтоқсан 2026". Then for each block: [project label], "DATA" row with "1 декабря"…,
 * metric rows (Бюджет (доллар) / Бюджет (тенге) / Показ / Клики / Количество лида). Column 1 is the month total and is skipped.
 */
export function parseAdsSheet(rows: string[][], project: string, currency: string, today: string): SheetAdDay[] {
  const first = rows[0] ?? [];
  const iMonthLabel = first.findIndex((c) => c.trim().toLowerCase().startsWith("ай"));
  const month = iMonthLabel >= 0 ? monthLabelToIso(first.slice(iMonthLabel + 1).find((c) => c.trim()) ?? "") : null;
  if (!month) throw new Error("Ads tab: month («Ай:») not found in the first row.");
  const want = project.trim().toLowerCase();
  const useUsd = currency.toUpperCase() === "USD";

  let current: string | null = null;
  let dateCols: { i: number; date: string }[] = [];
  const out = new Map<string, SheetAdDay>();
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const head = (row[0] ?? "").trim();
    const low = head.toLowerCase();
    if (r === 0) current = head.replace(/^канал:\s*/i, "").toLowerCase();
    else if (head && (rows[r + 1]?.[0] ?? "").trim().toUpperCase() === "DATA") current = low;
    if (current !== want) continue;
    if (head.toUpperCase() === "DATA") {
      dateCols = [];
      row.forEach((c, i) => {
        const m = c.trim().toLowerCase().match(/^(\d{1,2})\s+(\S+)$/);
        if (i < 2 || !m) return;
        const mi = ruMonthIndex(m[2]);
        const mm = mi >= 0 ? String(mi + 1).padStart(2, "0") : month.slice(5);
        const date = `${month.slice(0, 4)}-${mm}-${m[1].padStart(2, "0")}`;
        if (date <= today) dateCols.push({ i, date });
      });
      continue;
    }
    const key =
      useUsd && low.startsWith("бюджет (доллар") ? "spend"
      : !useUsd && low.startsWith("бюджет (тенге") ? "spend"
      : low.startsWith("показ") ? "impressions"
      : low.startsWith("клики") ? "clicks"
      : low === "количество лида" ? "leads"
      : null;
    if (!key) continue;
    for (const { i, date } of dateCols) {
      const val = parseLocaleNumber(row[i]);
      if (val == null) continue;
      const d = out.get(date) ?? { date, spend: 0, impressions: 0, clicks: 0, leads: 0 };
      d[key] = val;
      out.set(date, d);
    }
  }
  return [...out.values()].filter((d) => d.spend > 0 || d.impressions > 0);
}

export const sheetAdId = (project: string) => `sheet:${project}`;

async function syncSheetAds(workspaceId: number, currency: string, today: string): Promise<number> {
  const project = env.sheetDaily.project;
  const id = sheetAdId(project);
  const days = parseAdsSheet(await fetchCsv(env.sheetDaily.adsGid!), project, currency, today);
  if (!days.length) return 0;
  const camp = { workspaceId, metaId: id, name: `${project} — Google Sheet («Таргет&Продажа»)`, status: null, effectiveStatus: null, updatedAt: new Date() };
  await db.insert(schema.adCampaigns).values(camp).onConflictDoUpdate({ target: [schema.adCampaigns.workspaceId, schema.adCampaigns.metaId], set: camp });
  for (const d of days) {
    const v = {
      workspaceId, date: d.date, adMetaId: id, adsetMetaId: id, campaignMetaId: id,
      spend: d.spend, impressions: Math.round(d.impressions), clicks: Math.round(d.clicks), linkClicks: Math.round(d.clicks), leads: Math.round(d.leads),
      raw: { source: "google_sheets" },
    };
    await db.insert(schema.adInsightsDaily).values(v).onConflictDoUpdate({
      target: [schema.adInsightsDaily.workspaceId, schema.adInsightsDaily.date, schema.adInsightsDaily.adMetaId], set: v,
    });
  }
  return days.length;
}

export function toWorkspaceCurrency(amount: number, from: string, to: string, fx: number | undefined): number {
  if (from.toUpperCase() === to.toUpperCase()) return amount;
  if (!fx || !(fx > 0)) throw new Error(`Sheet amounts are in ${from}, ads in ${to}: set FX_CRM_PER_AD_CURRENCY.`);
  return Math.round((amount / fx) * 100) / 100;
}

export function parseDailyRows(rows: string[][], today: string) {
  const header = rows[0]?.map((h) => h.trim().toLowerCase()) ?? [];
  const col = (name: string) => header.findIndex((h) => h === name);
  const iDate = col("дата"), iLeads = col("лид в crm"), iAds = col("таргет"), iWon = col("успешно");
  if (iDate < 0 || iLeads < 0) throw new Error("Daily tab: columns «Дата» and «Лид в CRM» not found.");
  const notTargetCols = NOT_TARGET.map(col).filter((i) => i >= 0);
  const out: { date: string; leads: number; adLeads: number | null; qualified: number | null; sales: number }[] = [];
  for (const r of rows.slice(1)) {
    const date = sheetDayToIso(r[iDate] ?? "", today);
    const leads = n(r[iLeads]);
    if (!date || leads == null) continue;
    const junk = notTargetCols.reduce((s, i) => s + (n(r[i]) ?? 0), 0);
    out.push({
      date, leads,
      adLeads: iAds >= 0 ? n(r[iAds]) : null,
      qualified: notTargetCols.length ? Math.max(0, leads - junk) : null,
      sales: iWon >= 0 ? n(r[iWon]) ?? 0 : 0,
    });
  }
  return out;
}

export async function syncSheetDaily(workspaceId: number): Promise<{ days: number; months: number; adDays: number }> {
  requireConfigured("sheet_daily");
  const ws = await db.query.workspaces.findFirst({ where: eq(schema.workspaces.id, workspaceId) });
  if (!ws) throw new Error("workspace not found");
  const today = todayIn(ws.timezone);

  const days = parseDailyRows(await fetchCsv(env.sheetDaily.gid!), today);
  for (const d of days) {
    const v = { workspaceId, ...d, source: "google_sheets" };
    await db.insert(schema.crmDaily).values(v).onConflictDoUpdate({ target: [schema.crmDaily.workspaceId, schema.crmDaily.date], set: v });
  }

  let months = 0;
  if (env.sheetDaily.monthlyGid) {
    const rows = await fetchCsv(env.sheetDaily.monthlyGid);
    const h = rows[0]?.map((x) => x.trim().toLowerCase()) ?? [];
    const iMonth = h.indexOf("ай"), iProj = h.indexOf("жоба");
    const iCount = h.indexOf("сатылым саны"), iSum = h.findIndex((x) => x.startsWith("сатылым сомасы"));
    for (const r of rows.slice(1)) {
      const month = monthLabelToIso(r[iMonth] ?? "");
      if (!month || (iProj >= 0 && (r[iProj] ?? "").trim() !== env.sheetDaily.project)) continue;
      const sum = iSum >= 0 ? n(r[iSum]) : null;
      const v = {
        workspaceId, month, source: "google_sheets",
        revenue: sum == null || sum === 0 ? null : toWorkspaceCurrency(sum, env.crmCurrency, ws.currency, env.fxCrmPerAdCurrency),
        sales: iCount >= 0 ? n(r[iCount]) : null,
      };
      await db.insert(schema.crmMonthly).values(v).onConflictDoUpdate({ target: [schema.crmMonthly.workspaceId, schema.crmMonthly.month], set: v });
      months++;
    }
  }
  // Ad totals from the sheet only while the Meta API is not connected (Meta sync removes them).
  const adDays = env.sheetDaily.adsGid && !env.meta.accessToken ? await syncSheetAds(workspaceId, ws.currency, today) : 0;
  return { days: days.length, months, adDays };
}

const FRESH_MS = 3 * 60 * 60 * 1000;

/**
 * Pulls the sheet on page load when the last sheet sync is older than 3 hours (or never ran),
 * so the owner does not have to press «Синхрондау». Live workspaces only; errors are recorded, never thrown.
 */
export async function ensureFreshSheet(ws: { id: number; mode: string }): Promise<void> {
  if (ws.mode !== "live" || !isConfigured("sheet_daily")) return;
  const last = await db.query.syncRuns.findFirst({
    where: and(eq(schema.syncRuns.workspaceId, ws.id), eq(schema.syncRuns.kind, "sheet_daily")),
    orderBy: desc(schema.syncRuns.startedAt),
  });
  if (last && Date.now() - last.startedAt.getTime() < FRESH_MS) return;
  try {
    await runSync(ws.id, "sheet_daily", async () => {
      const r = await syncSheetDaily(ws.id);
      return r.days + r.months + r.adDays;
    });
  } catch {
    /* recorded in sync_runs; the page shows the error */
  }
}
