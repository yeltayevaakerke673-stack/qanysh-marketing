import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { isConfigured } from "@/lib/env";
import { creativePerformance } from "@/lib/queries";
import { addDays, todayIn } from "@/lib/dates";
import { fmtMoney, fmtNum, fmtPct, fmtX } from "@/lib/format";
import { L } from "@/lib/l";
import { PageHeader, Section, Badge, Empty, NotConnected } from "@/components/ui";
import { AiBriefForm, ManualCreativeForm } from "@/components/creative-forms";

export default async function CreativeListPage() {
  const { ws } = await pageCtx();
  const { t, lang } = await getT();
  const today = todayIn(ws.timezone);
  const [creatives, variants, perf] = await Promise.all([
    db.select().from(schema.creatives).where(eq(schema.creatives.workspaceId, ws.id)).orderBy(desc(schema.creatives.number)),
    db.select({ id: schema.creativeVariants.id, creativeId: schema.creativeVariants.creativeId, format: schema.creativeVariants.format, version: schema.creativeVariants.version }).from(schema.creativeVariants),
    creativePerformance(ws.id, addDays(today, -89), today),
  ]);
  const thumb = (cid: number) =>
    variants.filter((v) => v.creativeId === cid && v.format === "post").sort((a, b) => b.version - a.version)[0]?.id;
  const m = (v: number | null) => fmtMoney(v, lang, ws.currency);
  const statusTone = { draft: "slate", approved: "green", in_ads: "blue", archived: "amber" } as const;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.nav.creative}
        subtitle={t.creative.textNote}
        right={<Link href="/creative/best" className="btn-secondary text-sm">🏆 {L(lang, "Бұрын жақсы өткен креативтер", "Лучшие креативы за всё время")}</Link>}
      />
      {!isConfigured("llm") && (
        <NotConnected
          title={L(lang, "AI креатив жасау әзірге ҚОСЫЛМАҒАН", "AI-генерация креативов пока НЕ подключена")}
          missing={["ANTHROPIC_API_KEY"]}
          note={L(lang,
            "Claude кілті Vercel-ге қосылғанда AI идеядан ТЗ, мәтін және POST/STORY макеттерін жасайды. Оған дейін тек қолмен ТЗ жасауға болады.",
            "Когда ключ Claude будет добавлен в Vercel, AI будет делать ТЗ, тексты и макеты POST/STORY из идеи. До этого можно создавать ТЗ только вручную.")}
        />
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={`✨ ${t.creative.aiBrief}`}>
          <AiBriefForm
            ready={isConfigured("llm")}
            labels={{ aiBrief: t.creative.aiBrief, idea: t.creative.idea, keyNeeded: t.common.keyNeeded }}
            placeholder={L(lang,
              "Мысалы: №90 және №147 мектептер маңындағы 2–5 сынып ата-аналары. Боль: баласы олимпиадаға дайын емес деп қорқады.",
              "Например: родители учеников 2–5 классов рядом со школами №90 и №147. Боль: боятся, что ребёнок не готов к олимпиадам.")}
          />
        </Section>
        <Section title={t.creative.newBrief}>
          <ManualCreativeForm
            l={{ create: t.common.create, title: L(lang, "ТЗ атауы", "Название ТЗ"), audience: t.creative.audience, pain: t.creative.pain, hypothesis: t.creative.hypothesis,
              headline: t.creative.headline, subheadline: t.creative.subheadline, body: t.creative.body, cta: t.creative.cta, keyIdea: t.creative.keyIdea, visual: t.creative.visual }}
          />
        </Section>
      </div>

      <Section title={`${t.creative.list} · ${t.creative.performance} (90 ${L(lang, "күн", "дней")})`}>
        {creatives.length === 0 ? (
          <Empty text={t.common.noData} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {creatives.map((c) => {
              const p = perf.get(c.id);
              const vid = thumb(c.id);
              return (
                <Link key={c.id} href={`/creative/${c.id}`} className="group overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:shadow-md">
                  <div className="flex aspect-[4/5] items-center justify-center bg-slate-100">
                    {vid && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/creatives/variants/${vid}/render`} alt={c.title} loading="lazy" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="space-y-1.5 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="truncate text-sm font-semibold">ТЗ №{c.number} — {c.title}</div>
                      <Badge tone={statusTone[c.status]}>{c.status}</Badge>
                    </div>
                    <div className="line-clamp-2 text-xs text-slate-500">{c.audience}</div>
                    {p ? (
                      <div className="grid grid-cols-3 gap-1 text-[11px] text-slate-600">
                        <span>{t.kpi.spend}: <b>{m(p.spend)}</b></span>
                        <span>CTR: <b>{fmtPct(p.ctr, lang)}</b></span>
                        <span>CPL: <b>{m(p.cpl)}</b></span>
                        <span>{t.kpi.leads}: <b>{fmtNum(p.leads, lang)}</b></span>
                        <span>{t.kpi.salesCount}: <b>{fmtNum(p.sales, lang)}</b></span>
                        <span>ROAS: <b>{fmtX(p.roas, lang)}</b></span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400">{L(lang, "Meta жарнамасымен байланыспаған", "Не связан с объявлением Meta")}</div>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </Section>
    </div>
  );
}
