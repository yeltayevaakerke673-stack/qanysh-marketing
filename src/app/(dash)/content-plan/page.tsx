import Link from "next/link";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { L } from "@/lib/l";
import { todayIn } from "@/lib/dates";
import { loadContentPlan } from "@/lib/integrations/content-plan";
import { planSummary, type PlanRow, type PlanStatus } from "@/lib/content-plan";
import { PageHeader, Section, Empty, Badge, NotConnected } from "@/components/ui";

const KZ_MONTHS = ["Қаңтар", "Ақпан", "Наурыз", "Сәуір", "Мамыр", "Маусым", "Шілде", "Тамыз", "Қыркүйек", "Қазан", "Қараша", "Желтоқсан"];
const WEEKDAYS_KZ = ["Жс", "Дс", "Сс", "Ср", "Бс", "Жм", "Сб"];

const STATUS: Record<PlanStatus, { kk: string; ru: string; tone: "green" | "red" | "amber" | "slate" }> = {
  done: { kk: "Жасалды", ru: "Сделано", tone: "green" },
  not_done: { kk: "Жасалмады", ru: "Не сделано", tone: "red" },
  open: { kk: "Күтілуде", ru: "В плане", tone: "amber" },
  other: { kk: "", ru: "", tone: "slate" },
};

const monthOf = (r: PlanRow) => r.month || (r.date ? `${KZ_MONTHS[+r.date.slice(5, 7) - 1]} ${r.date.slice(0, 4)}` : "—");

export default async function ContentPlanPage({ searchParams }: { searchParams: Promise<{ tab?: string; m?: string }> }) {
  await pageCtx();
  const { lang } = await getT();
  const sp = await searchParams;
  const tabs = await loadContentPlan();
  if (!tabs.length) return <NotConnected title={L(lang, "Контент-план қосылмаған", "Контент-план не подключён")} missing={["CONTENT_PLAN_TABS"]} />;
  const tab = tabs.find((t) => t.gid === sp.tab) ?? tabs[0];
  const today = todayIn();
  const months = [...new Set(tab.rows.map(monthOf))];
  const current = `${KZ_MONTHS[+today.slice(5, 7) - 1]} ${today.slice(0, 4)}`;
  const month = sp.m && months.includes(sp.m) ? sp.m : months.includes(current) ? current : tab.selectedMonth && months.includes(tab.selectedMonth) ? tab.selectedMonth : months.at(-1) ?? current;
  const rows = tab.rows.filter((r) => monthOf(r) === month).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  const s = planSummary(rows);
  const byDate = new Map<string, PlanRow[]>();
  for (const r of rows) byDate.set(r.date ?? r.dateRaw, [...(byDate.get(r.date ?? r.dateRaw) ?? []), r]);
  const overdue = rows.filter((r) => r.date && r.date < today && r.status === "open").length;
  const qs = (o: Record<string, string>) => `/content-plan?${new URLSearchParams({ tab: tab.gid, m: month, ...o })}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title={L(lang, "🗓 Контент-план", "🗓 Контент-план")}
        subtitle={L(lang, "Google Sheets-тегі кестеден оқылады. Кестеде өзгертсеңіз, мұнда 5 минут ішінде шығады.", "Читается из таблицы Google Sheets. Изменения появляются здесь в течение 5 минут.")}
        right={tab.url ? <a href={tab.url} target="_blank" rel="noreferrer" className="btn-secondary">{L(lang, "Кестені ашу ↗", "Открыть таблицу ↗")}</a> : undefined}
      />

      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <Link key={t.gid} href={`/content-plan?tab=${t.gid}`} className={`badge px-3 py-1 text-sm ${t.gid === tab.gid ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700"}`}>{t.name}</Link>
        ))}
      </div>

      {tab.error ? (
        <NotConnected title={L(lang, "Бұл бетті оқу мүмкін болмады", "Не удалось прочитать вкладку")} missing={[]} note={tab.error} />
      ) : !tab.rows.length ? (
        <Empty text={L(lang, "Бұл бетте әзірге жоспар жоқ", "На этой вкладке пока нет плана")} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {months.map((m) => (
              <Link key={m} href={qs({ m })} className={`badge ${m === month ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-700"}`}>{m}</Link>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="card"><div className="text-xs text-slate-500">{L(lang, "Барлығы", "Всего")}</div><div className="text-2xl font-bold">{s.total}</div></div>
            <div className="card"><div className="text-xs text-slate-500">{L(lang, "Жасалды", "Сделано")}</div><div className="text-2xl font-bold text-emerald-600">{s.done}</div><div className="text-xs text-slate-400">{s.total ? Math.round((s.done / s.total) * 100) : 0}%</div></div>
            <div className="card"><div className="text-xs text-slate-500">{L(lang, "Жасалмады", "Не сделано")}</div><div className="text-2xl font-bold text-rose-600">{s.notDone}</div></div>
            <div className="card"><div className="text-xs text-slate-500">{L(lang, "Күтілуде", "В плане")}</div><div className="text-2xl font-bold text-amber-600">{s.open}</div>{overdue > 0 && <div className="text-xs text-rose-600">{L(lang, `${overdue} күні өтіп кеткен, статусы жоқ`, `${overdue} с прошедшей датой без статуса`)}</div>}</div>
          </div>

          <Section title={L(lang, "Канал бойынша", "По каналам")}>
            <div className="flex flex-wrap gap-2 text-sm">
              {s.byChannel.map(([ch, c]) => (
                <span key={ch} className="rounded-lg border border-slate-200 px-3 py-1.5">{ch}: <b>{c.done}</b>/{c.total}</span>
              ))}
            </div>
          </Section>

          <Section title={`${tab.name} · ${month}`}>
            {!rows.length ? (
              <Empty text={L(lang, "Бұл айда жоспар жоқ", "В этом месяце плана нет")} />
            ) : (
              <div className="space-y-3">
                {[...byDate.entries()].map(([d, items]) => {
                  const iso = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
                  const isToday = iso === today;
                  return (
                    <div key={d} className={`rounded-xl border p-3 ${isToday ? "border-brand-400 bg-brand-50" : "border-slate-200 bg-white"}`}>
                      <div className="mb-2 text-sm font-bold text-slate-800">
                        {iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)} · ${WEEKDAYS_KZ[new Date(`${iso}T00:00:00Z`).getUTCDay()]}` : d || "—"}
                        {isToday && <span className="ml-2 text-xs text-brand-700">{L(lang, "бүгін", "сегодня")}</span>}
                      </div>
                      <div className="space-y-2">
                        {items.map((r, i) => {
                          const st = STATUS[r.status];
                          const late = r.status === "open" && iso && iso < today;
                          return (
                            <div key={i} className="flex flex-wrap items-start gap-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0">
                              <Badge tone="blue">{r.channel || "—"}</Badge>
                              <Badge tone={late ? "red" : st.tone}>{r.status === "other" ? r.statusRaw : late ? L(lang, "Кешікті", "Просрочено") : L(lang, st.kk, st.ru)}</Badge>
                              <div className="min-w-0 flex-1 text-sm">
                                {r.location && <div className="font-semibold text-slate-800">{r.location}</div>}
                                {r.comment && <div className="whitespace-pre-wrap text-slate-700">{r.comment}</div>}
                                {r.references.length > 0 && (
                                  <div className="mt-1 flex flex-wrap gap-2 text-xs">
                                    {r.references.map((u, j) => (
                                      <a key={j} href={u} target="_blank" rel="noreferrer" className="text-brand-700 underline">
                                        {u.includes("instagram.com") ? "Instagram" : u.includes("canva") ? "Canva" : L(lang, "Сілтеме", "Ссылка")} {j + 1} ↗
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
