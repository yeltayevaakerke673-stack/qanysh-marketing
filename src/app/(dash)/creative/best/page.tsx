import Link from "next/link";
import { and, desc, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/workspace";
import { ensureFreshHistory } from "@/lib/auto-sync";
import { getT } from "@/lib/i18n-server";
import { isConfigured } from "@/lib/env";
import { lastSync } from "@/lib/queries";
import { fmtMoney, fmtNum, fmtPct, fmtDateTime } from "@/lib/format";
import { L } from "@/lib/l";
import { PageHeader, Section, Badge, Empty } from "@/components/ui";
import { ActionButton } from "@/components/forms";
import { syncHistoryAction } from "@/app/actions/target";

// First all-time pull can take a while.
// The all-time Meta history pull can take a few minutes on first run.
export const maxDuration = 300;

const MIN_LEADS = 5;
const isStatic = (t: string | null) => t !== "VIDEO";

export default async function BestCreativesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { ws, session } = await pageCtx();
  await ensureFreshHistory(ws);
  const { lang } = await getT();
  const sp = await searchParams;
  const onlyStatic = sp.type !== "all";
  const [rows, sync] = await Promise.all([
    db.select().from(schema.adHistory).where(and(eq(schema.adHistory.workspaceId, ws.id), gt(schema.adHistory.spend, 0))).orderBy(desc(schema.adHistory.spend)),
    lastSync(ws.id, "meta_history"),
  ]);
  const m = (v: number | null) => fmtMoney(v, lang, ws.currency);

  const all = rows.map((r) => ({
    ...r,
    cpl: r.leads > 0 ? r.spend / r.leads : null,
    ctr: r.impressions > 0 ? (r.clicks / r.impressions) * 100 : null,
  }));
  const pool = all.filter((r) => (onlyStatic ? isStatic(r.objectType) : true));
  const withLeads = pool.filter((r) => r.leads >= MIN_LEADS);
  const totalSpend = withLeads.reduce((s, r) => s + r.spend, 0);
  const totalLeads = withLeads.reduce((s, r) => s + r.leads, 0);
  const avgCpl = totalLeads > 0 ? totalSpend / totalLeads : null;
  const best = [...withLeads].sort((a, b) => a.cpl! - b.cpl!).slice(0, 12);
  const noLeads = pool.filter((r) => r.leads === 0 && avgCpl != null && r.spend >= avgCpl).sort((a, b) => b.spend - a.spend).slice(0, 6);

  const tab = (key: "static" | "all", label: string) => (
    <Link href={`/creative/best?type=${key}`} className={`rounded-md px-2.5 py-1 font-medium ${(key === "static") === onlyStatic ? "bg-slate-900 text-white" : "text-slate-600"}`}>{label}</Link>
  );

  const Card = ({ r, rank }: { r: (typeof all)[number]; rank?: number }) => (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="relative">
        {r.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.imageUrl} alt={r.name} loading="lazy" referrerPolicy="no-referrer" className="aspect-[4/5] w-full bg-slate-100 object-cover" />
        ) : (
          <div className="flex aspect-[4/5] w-full items-center justify-center bg-slate-100 text-xs text-slate-400">{L(lang, "Сурет жоқ (жарнама жойылған)", "Нет изображения (объявление удалено)")}</div>
        )}
        {rank != null && <span className="absolute left-2 top-2 rounded-full bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">#{rank}</span>}
      </div>
      <div className="space-y-1 p-2.5 text-xs">
        <div className="truncate font-semibold text-slate-800" title={r.name}>{r.name}</div>
        <div className="truncate text-slate-500" title={r.campaignName ?? ""}>{r.campaignName}</div>
        {r.title && <div className="line-clamp-2 text-slate-700" title={r.title}>«{r.title}»</div>}
        <div className="flex justify-between text-slate-600"><span>CPL</span><span className="font-semibold">{m(r.cpl)}</span></div>
        <div className="flex justify-between text-slate-600"><span>{L(lang, "Лид", "Лиды")}</span><span>{fmtNum(r.leads, lang)}</span></div>
        <div className="flex justify-between text-slate-600"><span>{L(lang, "Шығын", "Расход")}</span><span>{m(r.spend)}</span></div>
        <div className="flex justify-between text-slate-600"><span>CTR</span><span>{fmtPct(r.ctr, lang)}</span></div>
        <Badge tone={isStatic(r.objectType) ? "blue" : "amber"}>{isStatic(r.objectType) ? L(lang, "Статик", "Статика") : L(lang, "Видео", "Видео")}</Badge>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={L(lang, "🏆 Бұрын жақсы өткен креативтер", "🏆 Лучшие креативы за всё время")}
        subtitle={L(lang, "Meta-дағы барлық жарнамалар (37 айға дейін), ең арзан лид бойынша", "Все объявления в Meta (до 37 месяцев), по самой дешёвой цене лида")}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs">{tab("static", L(lang, "Тек статик", "Только статика"))}{tab("all", L(lang, "Барлығы", "Все"))}</div>
            <ActionButton label={L(lang, "Жаңарту", "Обновить")} disabled={session.mode === "demo" || !isConfigured("meta_ads")} action={syncHistoryAction} />
          </div>
        }
      />
      <p className="text-xs text-slate-500">
        {L(lang, "Соңғы жаңарту", "Последнее обновление")}: {sync ? fmtDateTime(sync.finishedAt ?? sync.startedAt, lang) : "—"}
        {avgCpl != null && <> · {L(lang, `Орташа CPL (≥${MIN_LEADS} лид әкелгендер)`, `Средний CPL (с ≥${MIN_LEADS} лидами)`)}: {m(avgCpl)}</>}
      </p>

      {!isConfigured("meta_ads") ? (
        <Empty text={L(lang, "Meta қосылмаған", "Meta не подключена")} />
      ) : (
        <>
          <Section title={L(lang, `Ең арзан лид әкелгендер (кемінде ${MIN_LEADS} лид)`, `Самые дешёвые лиды (минимум ${MIN_LEADS} лидов)`)}>
            {best.length === 0 ? <Empty text={L(lang, "Дерек жоқ", "Нет данных")} /> : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                {best.map((r, i) => <Card key={r.adMetaId} r={r} rank={i + 1} />)}
              </div>
            )}
          </Section>
          {noLeads.length > 0 && (
            <Section title={L(lang, "Қайталамау керек: орташа CPL-ден көп жұмсап, лид әкелмегендер", "Не повторять: потратили больше среднего CPL и не дали лидов")}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                {noLeads.map((r) => <Card key={r.adMetaId} r={r} />)}
              </div>
            </Section>
          )}
          <p className="text-xs text-slate-400">
            {L(lang,
              "Барлық сандар Meta-дан. Лид = Meta лид-формасы/сайттағы лид + WhatsApp/Direct-та басталған жазысу (Meta «Начало переписки»). Жойылған жарнамалардың суреті болмауы мүмкін. Meta сурет сілтемелері уақытша, бет күнде бір рет жаңарады.",
              "Все цифры из Meta. Лид = лид-форма/лид на сайте + начатые переписки в WhatsApp/Direct (Meta «Начало переписки»). У удалённых объявлений может не быть картинки. Ссылки на картинки Meta временные, страница обновляется раз в день.")}
          </p>
        </>
      )}
    </div>
  );
}
