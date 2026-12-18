import "server-only";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { engagementRate } from "./ig-export";

export async function loadIgPostStats(wsId: number) {
  const rows = await db.select().from(schema.igPostStats).where(eq(schema.igPostStats.workspaceId, wsId)).orderBy(desc(schema.igPostStats.publishedAt));
  const posts = rows.map((r) => ({ ...r, er: engagementRate(r) }));
  const byAcc = new Map<string, typeof posts>();
  for (const p of posts) byAcc.set(p.username, [...(byAcc.get(p.username) ?? []), p]);
  const sum = (xs: typeof posts, k: "views" | "reach" | "likes" | "shares" | "follows" | "comments" | "saves") =>
    xs.some((x) => x[k] != null) ? xs.reduce((a, x) => a + (x[k] ?? 0), 0) : null;
  const accounts = [...byAcc.entries()].map(([username, xs]) => {
    const withReach = xs.filter((x) => x.reach != null);
    const types = new Map<string, number>();
    for (const x of xs) types.set(x.postType ?? "—", (types.get(x.postType ?? "—") ?? 0) + 1);
    return {
      username,
      posts: xs.length,
      views: sum(xs, "views"),
      reach: sum(xs, "reach"),
      avgReach: withReach.length ? withReach.reduce((a, x) => a + (x.reach ?? 0), 0) / withReach.length : null,
      follows: sum(xs, "follows"),
      saves: sum(xs, "saves"),
      shares: sum(xs, "shares"),
      types: [...types.entries()].sort((a, b) => b[1] - a[1]),
      from: xs.reduce<Date | null>((m, x) => (x.publishedAt && (!m || x.publishedAt < m) ? x.publishedAt : m), null),
      to: xs.reduce<Date | null>((m, x) => (x.publishedAt && (!m || x.publishedAt > m) ? x.publishedAt : m), null),
    };
  }).sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0));
  const byType = new Map<string, { n: number; reach: number; nReach: number }>();
  for (const p of posts) {
    const t = byType.get(p.postType ?? "—") ?? { n: 0, reach: 0, nReach: 0 };
    t.n++;
    if (p.reach != null) { t.reach += p.reach; t.nReach++; }
    byType.set(p.postType ?? "—", t);
  }
  const typeStats = [...byType.entries()].map(([type, t]) => ({ type, posts: t.n, avgReach: t.nReach ? t.reach / t.nReach : null }));
  const importedAt = rows.reduce<Date | null>((m, r) => (!m || r.importedAt > m ? r.importedAt : m), null);
  return { posts, accounts, typeStats, importedAt };
}

export type IgPost = Awaited<ReturnType<typeof loadIgPostStats>>["posts"][number];
