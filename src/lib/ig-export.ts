import { parseCsv } from "./csv";

export type IgPostRow = {
  postId: string;
  username: string;
  caption: string | null;
  postType: string | null;
  publishedAt: Date | null;
  permalink: string | null;
  durationSec: number | null;
  views: number | null;
  reach: number | null;
  likes: number | null;
  shares: number | null;
  follows: number | null;
  comments: number | null;
  saves: number | null;
};

/** Header names in Meta Business Suite exports (Russian and English UI). */
const COLS: Record<keyof IgPostRow, string[]> = {
  postId: ["ID публикации", "Post ID"],
  username: ["Имя пользователя аккаунта", "Account username"],
  caption: ["Описание", "Description"],
  postType: ["Тип публикации", "Post type"],
  publishedAt: ["Время публикации", "Publish time"],
  permalink: ["Постоянная ссылка", "Permalink"],
  durationSec: ["Длительность (с.)", "Duration (sec)"],
  views: ["Просмотры", "Views"],
  reach: ["Охват", "Reach"],
  likes: ['Отметки "Нравится"', "Likes"],
  shares: ["Репосты", "Shares"],
  follows: ["Подписки", "Follows"],
  comments: ["Комментарии", "Comments"],
  saves: ["Сохранения", "Saves"],
};

/** Offset in minutes of a time zone at a given UTC instant. */
function tzOffsetMin(utc: Date, timeZone: string): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(utc)
    .reduce<Record<string, string>>((a, x) => ((a[x.type] = x.value), a), {});
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((asUtc - utc.getTime()) / 60000);
}

/** "12/17/2026 20:07" in the export's time zone (Meta Business Suite uses Pacific time) -> Date. */
export function parseExportTime(s: string, timeZone = "America/Los_Angeles"): Date | null {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const naive = Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5]);
  const off = tzOffsetMin(new Date(naive), timeZone);
  return new Date(naive - off * 60000);
}

const int = (s: string | undefined) => {
  if (s == null) return null;
  const t = s.replace(/[\s\u00a0]/g, "");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n) : null;
};

export type ParseResult = { rows: IgPostRow[]; missingColumns: string[]; skipped: number };

export function parseIgExport(text: string): ParseResult {
  const table = parseCsv(text.replace(/^\uFEFF/, "")).filter((r) => r.some((c) => c.trim() !== ""));
  if (!table.length) return { rows: [], missingColumns: Object.keys(COLS), skipped: 0 };
  const header = table[0].map((h) => h.trim());
  const idx = {} as Record<keyof IgPostRow, number>;
  const missing: string[] = [];
  for (const [k, names] of Object.entries(COLS) as [keyof IgPostRow, string[]][]) {
    idx[k] = header.findIndex((h) => names.includes(h));
    if (idx[k] < 0 && (k === "postId" || k === "username")) missing.push(names[0]);
  }
  if (missing.length) return { rows: [], missingColumns: missing, skipped: 0 };
  const get = (r: string[], k: keyof IgPostRow) => (idx[k] >= 0 ? r[idx[k]] : undefined);
  const rows: IgPostRow[] = [];
  let skipped = 0;
  for (const r of table.slice(1)) {
    const postId = get(r, "postId")?.trim();
    const username = get(r, "username")?.trim();
    if (!postId || !username) { skipped++; continue; }
    const str = (k: keyof IgPostRow) => get(r, k)?.trim() || null;
    rows.push({
      postId,
      username,
      caption: str("caption"),
      postType: str("postType"),
      publishedAt: str("publishedAt") ? parseExportTime(str("publishedAt")!) : null,
      permalink: str("permalink"),
      durationSec: int(get(r, "durationSec")),
      views: int(get(r, "views")),
      reach: int(get(r, "reach")),
      likes: int(get(r, "likes")),
      shares: int(get(r, "shares")),
      follows: int(get(r, "follows")),
      comments: int(get(r, "comments")),
      saves: int(get(r, "saves")),
    });
  }
  return { rows, missingColumns: [], skipped };
}

/** Engagements = likes + comments + shares + saves; rate is per reach. Null when reach is unknown or 0. */
export function engagementRate(p: Pick<IgPostRow, "reach" | "likes" | "comments" | "shares" | "saves">): number | null {
  if (!p.reach) return null;
  const e = (p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0) + (p.saves ?? 0);
  return (e / p.reach) * 100;
}
