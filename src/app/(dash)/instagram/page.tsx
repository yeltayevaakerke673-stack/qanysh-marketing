import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { integrationStatus } from "@/lib/env";
import { fmtNum, fmtDateTime } from "@/lib/format";
import { L } from "@/lib/l";
import { PageHeader, Section, Empty, Badge, NotConnected } from "@/components/ui";
import { AddIgForm } from "@/components/ig-forms";
import { ActionButton } from "@/components/forms";
import { fetchIgAccount } from "@/app/actions/instagram";
import { GroupedBars } from "@/components/charts";
import { catLabels } from "@/lib/ig-labels";


type Scores = { content: number | null; visual: number | null; offer: number | null };

export default async function InstagramPage() {
  const { ws, session } = await pageCtx();
  const { t, lang } = await getT();
  const accounts = await db.select().from(schema.igAccounts).where(eq(schema.igAccounts.workspaceId, ws.id)).orderBy(desc(schema.igAccounts.createdAt));
  const ids = accounts.map((a) => a.id);
  const [snaps, analyses, media] = ids.length
    ? await Promise.all([
        db.select().from(schema.igSnapshots).where(inArray(schema.igSnapshots.accountId, ids)).orderBy(desc(schema.igSnapshots.fetchedAt)),
        db.select().from(schema.igAnalyses).where(inArray(schema.igAnalyses.accountId, ids)).orderBy(desc(schema.igAnalyses.createdAt)),
        db.select().from(schema.igMedia).where(inArray(schema.igMedia.accountId, ids)),
      ])
    : [[], [], []];
  const lastSnap = (id: number) => snaps.find((s) => s.accountId === id && !s.error) ?? null;
  const lastErr = (id: number) => snaps.find((s) => s.accountId === id);
  const lastAnalysis = (id: number) => analyses.find((a) => a.accountId === id) ?? null;
  const avg = (id: number, k: "likeCount" | "commentsCount") => {
    const xs = media.filter((m) => m.accountId === id && m[k] != null).map((m) => m[k]!);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const reelsShare = (id: number) => {
    const xs = media.filter((m) => m.accountId === id);
    return xs.length ? (xs.filter((m) => m.productType === "REELS").length / xs.length) * 100 : null;
  };
  const cats = catLabels(lang);
  const ig = integrationStatus().find((s) => s.key === "instagram")!;
  const compared = accounts.filter((a) => lastAnalysis(a.id)).slice(0, 8);

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.nav.instagram}
        subtitle={t.ig.apiLimit}
        right={<Link href="/instagram/posts" className="btn-primary">{L(lang, "📥 Өз посттарымыздың статистикасы (CSV)", "📥 Статистика наших постов (CSV)")}</Link>}
      />
      {session.mode === "live" && !ig.configured && <NotConnected title={`Instagram API — ${t.common.notConnected}`} missing={ig.missing} note={L(lang, "Кілтсіз де аккаунт қосып, скриншот арқылы талдауға болады.", "Без ключей можно добавить аккаунт и анализировать по скриншотам.")} />}

      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <Section title={t.ig.add}>
          <AddIgForm l={{ add: t.ig.add }} cats={Object.entries(cats).map(([value, label]) => ({ value, label }))} />
        </Section>
        <Section title={t.ig.compare}>
          {compared.length < 2 ? (
            <Empty text={L(lang, "Салыстыру үшін кемінде 2 аккаунтты AI арқылы талдаңыз.", "Для сравнения проанализируйте хотя бы 2 аккаунта.")} />
          ) : (
            <>
              <GroupedBars
                locale={lang === "ru" ? "ru-RU" : "kk-KZ"}
                data={compared.map((a) => {
                  const s = (lastAnalysis(a.id)!.result as { scores?: Scores }).scores;
                  return { name: `@${a.username}`, content: s?.content ?? 0, visual: s?.visual ?? 0, offer: s?.offer ?? 0 };
                })}
                series={[
                  { key: "content", label: L(lang, "Контент", "Контент") },
                  { key: "visual", label: L(lang, "Визуал", "Визуал") },
                  { key: "offer", label: L(lang, "Оффер", "Оффер") },
                ]}
              />
              <p className="mt-1 text-xs text-slate-400">{L(lang, "AI бағасы 1–10. 0 = бағаланбады (дерек жеткіліксіз, мыс. скриншот жоқ).", "Оценка AI 1–10. 0 = не оценено (недостаточно данных, напр. нет скриншотов).")}</p>
            </>
          )}
        </Section>
      </div>

      <Section title={t.ig.accounts}>
        {accounts.length === 0 ? <Empty text={t.common.noData} /> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Account</th><th>{t.ig.category}</th><th className="text-right">{t.ig.followers}</th><th className="text-right">{t.ig.posts}</th>
                  <th className="text-right">{L(lang, "Орт. like", "Ср. лайки")}</th><th className="text-right">{L(lang, "Орт. коммент", "Ср. комм.")}</th><th className="text-right">Reels %</th>
                  <th>{t.common.source}</th><th>AI</th><th />
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => {
                  const s = lastSnap(a.id);
                  const err = lastErr(a.id);
                  const an = lastAnalysis(a.id);
                  return (
                    <tr key={a.id}>
                      <td><Link className="font-medium text-brand-700 hover:underline" href={`/instagram/${a.id}`}>@{a.username}</Link></td>
                      <td className="text-xs">{cats[a.category]}</td>
                      <td className="text-right">{fmtNum(s?.followers, lang)}</td>
                      <td className="text-right">{fmtNum(s?.mediaCount, lang)}</td>
                      <td className="text-right">{fmtNum(avg(a.id, "likeCount"), lang)}</td>
                      <td className="text-right">{fmtNum(avg(a.id, "commentsCount"), lang, 1)}</td>
                      <td className="text-right">{fmtNum(reelsShare(a.id), lang)}</td>
                      <td className="text-xs">
                        {s ? <Badge tone={s.source === "demo" ? "amber" : "green"}>{s.source} · {fmtDateTime(s.fetchedAt, lang)}</Badge> : err?.error ? <span className="text-rose-600" title={err.error}>API error</span> : "—"}
                      </td>
                      <td>{an ? <Badge tone="blue">✓</Badge> : "—"}</td>
                      <td>
                        <ActionButton label={t.ig.fetch} className="btn-secondary py-1 text-xs" disabled={session.mode === "demo" || !ig.configured}
                          action={async () => { "use server"; return fetchIgAccount(a.id); }} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
