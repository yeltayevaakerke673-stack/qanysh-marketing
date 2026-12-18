import Link from "next/link";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { L } from "@/lib/l";
import { fmtNum, fmtPct, fmtDateTime } from "@/lib/format";
import { loadIgPostStats, type IgPost } from "@/lib/ig-stats";
import { PageHeader, Section, Empty, Badge } from "@/components/ui";
import { IgCsvUpload } from "@/components/IgCsvUpload";

const SORTS = ["reach", "views", "er", "follows", "saves", "shares", "date"] as const;
type Sort = (typeof SORTS)[number];

export default async function IgPostsPage({ searchParams }: { searchParams: Promise<{ sort?: string; acc?: string; type?: string }> }) {
  const { ws } = await pageCtx();
  const { lang } = await getT();
  const sp = await searchParams;
  const sort: Sort = SORTS.includes(sp.sort as Sort) ? (sp.sort as Sort) : "reach";
  const { posts, accounts, typeStats, importedAt } = await loadIgPostStats(ws.id);
  const filtered = posts.filter((p) => (!sp.acc || p.username === sp.acc) && (!sp.type || p.postType === sp.type));
  const key = (p: IgPost) => (sort === "date" ? p.publishedAt?.getTime() ?? 0 : sort === "er" ? p.er ?? -1 : (p[sort] ?? -1));
  const sorted = [...filtered].sort((a, b) => key(b) - key(a));
  const qs = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ sort, acc: sp.acc, type: sp.type, ...o })) if (v) u.set(k, v);
    return `/instagram/posts?${u}`;
  };
  const colLabel: Record<Sort, string> = {
    reach: L(lang, "Охват", "Охват"), views: L(lang, "Көрулер", "Просмотры"), er: "ER %", follows: L(lang, "Жазылу", "Подписки"),
    saves: L(lang, "Сақтау", "Сохр."), shares: L(lang, "Репост", "Репосты"), date: L(lang, "Күні", "Дата"),
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={L(lang, "📥 Instagram посттарының статистикасы", "📥 Статистика постов Instagram")}
        subtitle={L(lang, "Дерек көзі: Meta Business Suite-тен жүктелген CSV файл (Instagram API емес)", "Источник: CSV-выгрузка из Meta Business Suite (не Instagram API)")}
        right={<Link href="/instagram" className="btn-secondary">← Instagram</Link>}
      />

      <Section title={L(lang, "Файл жүктеу", "Загрузить файл")} right={importedAt ? <span className="text-xs text-slate-400">{L(lang, "Соңғы жүктеу", "Последняя загрузка")}: {fmtDateTime(importedAt, lang)}</span> : undefined}>
        <IgCsvUpload
          submit={L(lang, "Жүктеу", "Загрузить")}
          hint={L(lang, "Meta Business Suite → Статистика → Экспорттау → Instagram → Публикации → CSV. Сол посттар қайта жүктелсе, сандары жаңарады.", "Meta Business Suite → Статистика → Экспорт → Instagram → Публикации → CSV. Повторная загрузка обновляет цифры тех же постов.")}
        />
      </Section>

      {!posts.length ? (
        <Empty text={L(lang, "Әзірге файл жүктелмеген", "Файл ещё не загружен")} />
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            {accounts.map((a) => (
              <Link key={a.username} href={qs({ acc: sp.acc === a.username ? undefined : a.username })} className={`card block p-4 ${sp.acc === a.username ? "ring-2 ring-brand-500" : ""}`}>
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

          <Section title={L(lang, "Формат бойынша орташа охват", "Средний охват по формату")}>
            <div className="flex flex-wrap gap-2 text-sm">
              {typeStats.map((t) => (
                <Link key={t.type} href={qs({ type: sp.type === t.type ? undefined : t.type })} className={`rounded-lg border px-3 py-2 ${sp.type === t.type ? "border-brand-500 bg-brand-50" : "border-slate-200"}`}>
                  {t.type}: <b>{fmtNum(t.avgReach, lang)}</b> <span className="text-xs text-slate-500">({t.posts})</span>
                </Link>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">{L(lang, "Посттар әр түрлі уақытта жарияланған, сондықтан ескі посттардың охваты көбірек жиналған болуы мүмкін.", "Посты опубликованы в разное время: у старых постов охват мог накопиться больше.")}</p>
          </Section>

          <Section title={`${L(lang, "Посттар", "Посты")} (${sorted.length})`}>
            <div className="mb-2 flex flex-wrap gap-1 text-xs">
              {SORTS.map((s) => (
                <Link key={s} href={qs({ sort: s })} className={`badge ${s === sort ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700"}`}>{colLabel[s]}</Link>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1 pr-2">{L(lang, "Пост", "Пост")}</th>
                    <th className="pr-2">{colLabel.date}</th>
                    <th className="pr-2 text-right">{colLabel.views}</th>
                    <th className="pr-2 text-right">{colLabel.reach}</th>
                    <th className="pr-2 text-right">♥</th>
                    <th className="pr-2 text-right">💬</th>
                    <th className="pr-2 text-right">{colLabel.shares}</th>
                    <th className="pr-2 text-right">{colLabel.saves}</th>
                    <th className="pr-2 text-right">{colLabel.follows}</th>
                    <th className="text-right">ER</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.slice(0, 200).map((p) => (
                    <tr key={p.id} className="border-t border-slate-100 align-top">
                      <td className="max-w-md py-1.5 pr-2">
                        <div className="flex flex-wrap gap-1 text-xs"><Badge>@{p.username}</Badge><Badge tone="blue">{p.postType ?? "—"}</Badge></div>
                        <div className="mt-0.5 line-clamp-2 text-slate-700">{p.caption ?? <i className="text-slate-400">{L(lang, "мәтінсіз", "без текста")}</i>}</div>
                        {p.permalink && <a className="text-xs text-brand-700 underline" href={p.permalink} target="_blank" rel="noreferrer">{L(lang, "Ашу ↗", "Открыть ↗")}</a>}
                      </td>
                      <td className="whitespace-nowrap pr-2 text-xs">{fmtDateTime(p.publishedAt, lang)}</td>
                      <td className="pr-2 text-right">{fmtNum(p.views, lang)}</td>
                      <td className="pr-2 text-right font-semibold">{fmtNum(p.reach, lang)}</td>
                      <td className="pr-2 text-right">{fmtNum(p.likes, lang)}</td>
                      <td className="pr-2 text-right">{fmtNum(p.comments, lang)}</td>
                      <td className="pr-2 text-right">{fmtNum(p.shares, lang)}</td>
                      <td className="pr-2 text-right">{fmtNum(p.saves, lang)}</td>
                      <td className="pr-2 text-right">{fmtNum(p.follows, lang)}</td>
                      <td className="text-right">{fmtPct(p.er, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">ER = ({L(lang, "лайк + комментарий + репост + сақтау", "лайки + комментарии + репосты + сохранения")}) / {L(lang, "охват", "охват")}.</p>
          </Section>
        </>
      )}
    </div>
  );
}
