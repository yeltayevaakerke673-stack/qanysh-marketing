/** Content plan rows typed by the team in the owner's Google Sheet (tabs like «Астана КП»). Pure parsing, no I/O. */

export type PlanStatus = "done" | "not_done" | "open" | "other";

export type PlanRow = {
  date: string | null; // YYYY-MM-DD
  dateRaw: string;
  channel: string;
  status: PlanStatus;
  statusRaw: string;
  references: string[];
  referenceText: string;
  location: string;
  comment: string;
  month: string;
};

const find = (header: string[], names: string[]) => header.findIndex((h) => names.some((n) => h.trim().toLowerCase().startsWith(n.toLowerCase())));

export function planStatus(v: string): PlanStatus {
  const s = v.trim().toLowerCase();
  if (!s) return "open";
  if (s.startsWith("жасалмады") || s.startsWith("не сделано") || s.startsWith("отмен")) return "not_done";
  if (s.startsWith("жасалды") || s.startsWith("сделано") || s.startsWith("готово")) return "done";
  return "other";
}

/** "13.11.2026" → "2026-11-13". */
export function planDate(v: string): string | null {
  const m = v.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [+m[1], +m[2], +m[3]];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseContentPlan(rows: string[][]): { rows: PlanRow[]; selectedMonth: string | null; ok: boolean } {
  const hi = rows.findIndex((r) => r.some((c) => c.trim() === "Дата") && r.some((c) => /^канал/i.test(c.trim())));
  if (hi < 0) return { rows: [], selectedMonth: null, ok: false };
  const header = rows[hi];
  const ix = {
    date: find(header, ["Дата"]),
    channel: find(header, ["Канал"]),
    status: find(header, ["Статус"]),
    ref: find(header, ["Референс"]),
    location: find(header, ["Локация"]),
    comment: find(header, ["Коммент"]),
    month: find(header, ["Ай", "Месяц"]),
  };
  const sel = rows.slice(0, hi).find((r) => /ай таңдаңыз|выберите месяц/i.test(r[0] ?? ""));
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const out: PlanRow[] = [];
  for (const r of rows.slice(hi + 1)) {
    const dateRaw = get(r, ix.date);
    const channel = get(r, ix.channel);
    const comment = get(r, ix.comment);
    const referenceText = get(r, ix.ref);
    if (!dateRaw && !channel && !comment && !referenceText) continue;
    const statusRaw = get(r, ix.status);
    out.push({
      date: planDate(dateRaw),
      dateRaw,
      channel,
      status: planStatus(statusRaw),
      statusRaw,
      references: [...referenceText.matchAll(/https:\/\/[^\s,]+/g)].map((m) => m[0]),
      referenceText,
      location: get(r, ix.location),
      comment,
      month: get(r, ix.month),
    });
  }
  return { rows: out, selectedMonth: sel ? (sel[1] ?? "").trim() || null : null, ok: true };
}

export function planSummary(rows: PlanRow[]) {
  const byChannel = new Map<string, { total: number; done: number }>();
  for (const r of rows) {
    const c = byChannel.get(r.channel || "—") ?? { total: 0, done: 0 };
    c.total++;
    if (r.status === "done") c.done++;
    byChannel.set(r.channel || "—", c);
  }
  return {
    total: rows.length,
    done: rows.filter((r) => r.status === "done").length,
    notDone: rows.filter((r) => r.status === "not_done").length,
    open: rows.filter((r) => r.status === "open" || r.status === "other").length,
    byChannel: [...byChannel.entries()].sort((a, b) => b[1].total - a[1].total),
  };
}
