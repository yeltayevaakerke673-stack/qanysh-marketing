import "server-only";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { env, requireConfigured } from "@/lib/env";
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
  if (idx < 0) idx = RU_MONTHS.findIndex((p, i) => (i === 4 ? m[1] === "май" : m[1].startsWith(p)));
  return idx < 0 ? null : `${m[2]}-${String(idx + 1).padStart(2, "0")}`;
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

export async function syncSheetDaily(workspaceId: number): Promise<{ days: number; months: number }> {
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
  return { days: days.length, months };
}
