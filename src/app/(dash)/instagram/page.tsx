import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { integrationStatus } from "@/lib/env";
import { fmtNum, fmtDateTime } from "@/lib/format";
import { L } from "@/lib/l";
import { PageHeader, Section, Empty, Badge } from "@/components/ui";
import { AddIgForm } from "@/components/ig-forms";
import { ActionButton } from "@/components/forms";
import { fetchIgAccount } from "@/app/actions/instagram";
import { GroupedBars } from "@/components/charts";
import { catLabels } from "@/lib/ig-labels";
import { loadIgPostStats } from "@/lib/ig-stats";
import { IgCsvUpload } from "@/components/IgCsvUpload";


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
  const own = await loadIgPostStats(ws.id);
  const topPosts = [...own.posts].sort((a, b) => (b.reach ?? -1) - (a.reach ?? -1)).slice(0, 6);

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.nav.instagram}
        subtitle={t.ig.apiLimit}
        right={<Link href="/instagram/posts" className="btn-primary">{L(lang, "📥 Өз посттарымыздың статистикасы (CSV)", "📥 Статистика наших постов (CSV)")}</Link>}
      />

      <Section
        title={L(lang, "📊 Біздің аккаунттар (CSV файлынан)", "📊 Наши аккаунты (из CSV)")}
        right={own.importedAt ? <span className="text-xs text-slate-400">{L(lang, "Соңғы жүктеу", "Последняя загрузка")}: {fmtDateTime(own.importedAt, lang)}</span> : undefined}
      >
        {!own.posts.length ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              {L(lang,
                "Әзірге дерек жоқ. Meta Business Suite-тен жүктелген посттар файлын (CSV) осында таңдап, «Жүктеу» басыңыз. Instagram API қосылмаған, сондықтан деректер тек осы файлдан келеді.",
                "Данных пока нет. Выберите здесь CSV-файл постов из Meta Business Suite и нажмите «Загрузить». Instagram API не подключён, данные берутся только из этого файла.")}
            </p>
            <IgCsvUpload
              submit={L(lang, "Жүктеу", "Загрузить")}
              hint={L(lang, "Meta Business Suite → Статистика → Экспорттау → Instagram → Публикации → CSV.", "Meta Business Suite → Статистика → Экспорт → Instagram → Публикации → CSV.")}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              {own.accounts.map((a) => (
                <Link key={a.username} href={`/instagram/posts?acc=${encodeURIComponent(a.username)}`} className="card block p-4">
                  <div className="font-semibold">@{a.username}</div>
                  <div className="text-xs text-slate-500">{fmtDateTime(a.from, lang)?.slice(0, 10)} — {fmtDateTime(a.to, lang)?.slice(0, 10)}</div>
                  <div className="mt-2 grid grid-cols-2 gap-1 text-sm">
                    <span>{L(lang, "Посттар", "Постов")}: <b>{a.posts}</b></span>
                    <span>{L(lang, "Орт. охват", "Ср. охват")}: <b>{fmtNum(a.avgReach, lang)}</b></span>
                    <span>{L(lang, "Көрулер", "Просмотры")}: <b>{fmtNum(a.views, lang)}</b></span>
                    <span>{L(lang, "Жазылу", "Подписки")}: <b>{fmtNum(a.follows, lang)}</b></span>
                  </div>
                </Link>
              ))}
            </div>
            <div>
              <div className="mb-2 text-sm font-semibold">{L(lang, "Ең көп охват жинаған посттар", "Посты с наибольшим охватом")}</div>
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr><th>{L(lang, "Пост", "Пост")}</th><th>{L(lang, "Түрі", "Тип")}</th><th className="text-right">{L(lang, "Охват", "Охват")}</th><th className="text-right">ER %</th><th className="text-right">{L(lang, "Жазылу", "Подписки")}</th></tr>
                  </thead>
                  <tbody>
                    {topPosts.map((p) => (
                      <tr key={p.postId}>
                        <td className="max-w-md">
                          <div className="text-xs text-slate-500">@{p.username} · {fmtDateTime(p.publishedAt, lang)?.slice(0, 10)}</div>
                          {p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer" className="line-clamp-1 text-brand-700 hover:underline">{p.caption || "—"}</a> : <span className="line-clamp-1">{p.caption || "—"}</span>}
                        </td>
                        <td className="text-xs">{p.postType ?? "—"}</td>
                        <td className="text-right">{fmtNum(p.reach, lang)}</td>
                        <td className="text-right">{p.er == null ? "—" : fmtNum(p.er, lang, 1)}</td>
                        <td className="text-right">{fmtNum(p.follows, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Link href="/instagram/posts" className="mt-2 inline-block text-sm text-brand-700 hover:underline">{L(lang, "Барлық посттар, сүзгілер және жаңа файл жүктеу →", "Все посты, фильтры и загрузка нового файла →")}</Link>
            </div>
          </div>
        )}
      </Section>

      <p className="text-xs text-slate-500">
        {ig.configured
          ? null
          : L(lang,
              "Төмендегі бәсекелестер бөлімі: Instagram API қосылмаған, сондықтан «Жаңарту» батырмасы жұмыс істемейді. Бәсекелестерді AI арқылы талдау үшін Claude кілті де керек.",
              "Раздел конкурентов ниже: Instagram API не подключён, кнопка «Обновить» не работает. Для AI-анализа конкурентов также нужен ключ Claude.")}
      </p>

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
