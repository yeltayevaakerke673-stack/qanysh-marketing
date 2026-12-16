import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { progressCounts, monthlyProgress } from "@/lib/queries";
import { todayIn } from "@/lib/dates";
import { fmtMoney, fmtNum } from "@/lib/format";
import { L } from "@/lib/l";
import { PageHeader, Section, Kpi, Empty } from "@/components/ui";
import { GroupedBars, Funnel } from "@/components/charts";

export default async function ProgressPage() {
  const { ws } = await pageCtx();
  const { t, lang } = await getT();
  const [p, monthly] = await Promise.all([progressCounts(ws.id), monthlyProgress(ws.id, todayIn(ws.timezone))]);
  const locale = lang === "ru" ? "ru-RU" : "kk-KZ";
  return (
    <div className="space-y-5">
      <PageHeader title={t.nav.progress} subtitle={L(lang, "Барлық уақыт бойынша", "За всё время")} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Kpi label={t.progress.accountsAnalyzed} value={fmtNum(p.analyzed, lang)} hint={`${L(lang, "қосылған", "добавлено")}: ${p.accounts}`} />
        <Kpi label={t.progress.competitors} value={fmtNum(p.competitors, lang)} />
        <Kpi label={t.progress.hypotheses} value={fmtNum(p.hyps, lang)} />
        <Kpi label={t.progress.creativesGenerated} value={fmtNum(p.creativesN, lang)} />
        <Kpi label={t.progress.creativesInAds} value={fmtNum(p.inAds, lang)} />
        <Kpi label={t.progress.campaignsLaunched} value={fmtNum(p.campaigns, lang)} />
        <Kpi label={t.kpi.leadsCrm} value={fmtNum(p.leadsN, lang)} />
        <Kpi label={t.kpi.salesCount} value={fmtNum(p.salesN, lang)} />
        <Kpi label={t.kpi.revenue} value={fmtMoney(p.revenue, lang, ws.currency)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={L(lang, "Жұмыс воронкасы", "Воронка работы")}>
          <Funnel
            locale={locale}
            stages={[
              { label: t.progress.hypotheses, value: p.hyps },
              { label: t.progress.creativesGenerated, value: p.creativesN },
              { label: t.progress.creativesInAds, value: p.inAds },
            ]}
          />
        </Section>
        <Section title={L(lang, "Айлар бойынша: гипотезалар мен креативтер", "По месяцам: гипотезы и креативы")}>
          {monthly.length === 0 ? <Empty text={t.common.noData} /> : (
            <GroupedBars locale={locale} data={monthly.map((x) => ({ name: x.month, hypotheses: x.hypotheses, creatives: x.creatives }))}
              series={[{ key: "hypotheses", label: t.progress.hypotheses }, { key: "creatives", label: t.progress.creativesGenerated }]} />
          )}
        </Section>
        <Section title={L(lang, "Айлар бойынша: лидтер мен сатылымдар", "По месяцам: лиды и продажи")} className="lg:col-span-2">
          {monthly.length === 0 ? <Empty text={t.common.noData} /> : (
            <GroupedBars locale={locale} data={monthly.map((x) => ({ name: x.month, leads: x.leads, sales: x.sales }))}
              series={[{ key: "leads", label: t.kpi.leadsCrm }, { key: "sales", label: t.kpi.salesCount }]} />
          )}
        </Section>
      </div>
    </div>
  );
}
