/** Date range helpers. All dates are YYYY-MM-DD in the workspace timezone (Asia/Almaty). */
export type RangeKey = "day" | "week" | "month" | "custom";
export type DateRange = { key: RangeKey; from: string; to: string };

export function todayIn(tz = "Asia/Almaty", now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(d: string, n: number): string {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
}

const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function parseRange(sp: Record<string, string | string[] | undefined>, tz = "Asia/Almaty"): DateRange {
  const today = todayIn(tz);
  const key = (typeof sp.range === "string" ? sp.range : "month") as RangeKey;
  if (key === "custom" && isDate(sp.from) && isDate(sp.to) && sp.from <= sp.to) {
    return { key, from: sp.from, to: sp.to };
  }
  if (key === "day") return { key, from: today, to: today };
  if (key === "week") return { key, from: addDays(today, -6), to: today };
  return { key: "month", from: addDays(today, -29), to: today };
}

export function previousRange(r: DateRange): { from: string; to: string } {
  const n = daysBetween(r.from, r.to);
  return { from: addDays(r.from, -n), to: addDays(r.from, -1) };
}

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
