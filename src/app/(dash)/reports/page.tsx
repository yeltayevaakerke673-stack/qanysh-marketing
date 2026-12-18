import Link from "next/link";
import { ensureFresh } from "@/lib/auto-sync";

// First Meta pull on page load can take a while.
export const maxDuration = 60;
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { addDays, parseRange, todayIn } from "@/lib/dates";
import { fmtMoney, fmtNum, fmtPct, fmtX, fmtDateTime } from "@/lib/format";
import { isConfigured } from "@/lib/env";
import { L } from "@/lib/l";
import { PageHeader, Section, Empty, Badge, Kpi } from "@/components/ui";
import { GenerateReportButtons } from "@/components/report-client";
import { ActionButton } from "@/components/forms";
import { exportReportToSheets } from "@/app/actions/sales";
import type { Facts } from "@/lib/ai/facts";
import type { z } from "zod";
import type { ReportSchema } from "@/lib/ai/prompts";

type AI = z.infer<typeof ReportSchema>;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { ws, session } = await pageCtx();
  await ensureFresh(ws);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const today = todayIn(ws.timezone);
  const custom = parseRange({ ...sp, range: sp.from && sp.to ? "custom" : "month" }, ws.timezone);
  const list = await db.select({ id: schema.reports.id, period: schema.reports.period, from: schema.reports.from, to: schema.reports.to, createdAt: schema.reports.createdAt })
    .from(schema.reports).where(eq(schema.reports.workspaceId, ws.id)).orderBy(desc(schema.reports.createdAt)).limit(30);
  const selectedId = sp.id ? Number(sp.id) : list[0]?.id;
  const rep = selectedId ? await db.query.reports.findFirst({ where: and(eq(schema.reports.id, selectedId), eq(schema.reports.workspaceId, ws.id)) }) : null;
  const f = rep?.facts as Facts | undefined;
  const ai = rep?.ai as (AI & { error?: string }) | null | undefined;
  const m = (v: number | null | undefined) => fmtMoney(v ?? null, lang, f?.currency ?? ws.currency);
  const kindBadge = (k: "fact" | "assumption") => <Badge tone={k === "fact" ? "green" : "amber"}>{k === "fact" ? t.common.fact : t.common.assumption}</Badge>;
  const qLabels: Record<keyof AI["answers"], string> = lang === "ru" ? {
    spent: "Сколько потрачено на рекламу?", leads: "Сколько пришло лидов?", sales: "Сколько реальных продаж?", revenue: "Сколько денег поступило?",
    bestCampaignBySales: "Какая кампания принесла продажи?", bestCreative: "Какой креатив сработал лучше?", bestAudience: "Какая аудитория эффективна?",
    usefulInstagramIdeas: "Какие идеи взяли из Instagram?", progress: "Какой прогресс маркетинга?", nextSteps: "Что делать дальше?",
  } : {
    spent: "Жарнамаға қанша ақша жұмсалды?", leads: "Қанша лид келді?", sales: "Қанша нақты сатылым болды?", revenue: "Қанша ақша түсті?",
    bestCampaignBySales: "Қай кампания сатылым әкелді?", bestCreative: "Қай креатив жақсы жұмыс істеді?", bestAudience: "Қай аудитория тиімді болды?",
    usefulInstagramIdeas: "Instagram-нан қандай пайдалы идея алдық?", progress: "Маркетинг прогресі қандай?", nextSteps: "Келесіде не істеу керек?",
  };

  return (
    <div className="space-y-5">
      <PageHeader title={t.nav.reports} subtitle={isConfigured("llm") ? undefined : `${t.common.keyNeeded}: ANTHROPIC_API_KEY — ${L(lang, "есепте тек фактілер болады", "в отчёте будут только факты")}`} />
      <Section>
        <GenerateReportButtons
          labels={{ generate: t.reports.generate }}
          ranges={[
            { period: "day", from: addDays(today, -1), to: addDays(today, -1), label: t.reports.daily },
            { period: "week", from: addDays(today, -7), to: addDays(today, -1), label: t.reports.weekly },
            { period: "month", from: addDays(today, -30), to: addDays(today, -1), label: t.reports.monthly },
            { period: "custom", from: custom.from, to: custom.to, label: `${custom.from}—${custom.to}` },
          ]}
        />
      </Section>

      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <Section title={L(lang, "Есептер", "Отчёты")}>
          {list.length === 0 ? <Empty text={t.common.noData} /> : (
            <ul className="space-y-1 text-sm">
              {list.map((r) => (
                <li key={r.id}>
                  <Link href={`/reports?id=${r.id}`} className={`block rounded px-2 py-1 ${r.id === selectedId ? "bg-brand-50 text-brand-700" : "hover:bg-slate-50"}`}>
                    {r.period} · {r.from}—{r.to}
                    <div className="text-[10px] text-slate-400">{fmtDateTime(r.createdAt, lang)}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {!rep || !f ? <Empty text={t.common.noData} /> : (
          <div className="space-y-4">
            <Section
              title={`${rep.period} · ${rep.from} — ${rep.to}`}
              right={<ActionButton label={t.reports.exportSheets} disabled={session.mode === "demo" || !isConfigured("google_sheets")} action={async () => { "use server"; return exportReportToSheets(rep.id); }} />}
            >
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Kpi label={t.kpi.spend} value={m(f.kpis.spend as number | null)} />
                <Kpi label={t.kpi.leadsCrm} value={fmtNum(f.kpis.leadsCrm as number | null, lang)} />
                <Kpi label={t.kpi.salesCount} value={fmtNum(f.kpis.sales as number | null, lang)} />
                <Kpi label={t.kpi.revenue} value={m(f.kpis.revenue as number | null)} />
                <Kpi label="CPL" value={m(f.kpis.cpl as number | null)} />
                <Kpi label="CPA" value={m(f.kpis.cps as number | null)} />
                <Kpi label="ROAS" value={fmtX(f.kpis.roas as number | null, lang)} />
                <Kpi label={t.kpi.conversion} value={fmtPct(f.kpis.conversion as number | null, lang)} />
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {t.common.source}: Meta Ads {f.dataAvailability.metaAds ? "✓" : "✗"} · Sheets/CRM {f.dataAvailability.leadsFromSheetsOrCrm ? "✓" : "✗"} · {L(lang, "Шығындар", "Расходы")} {f.dataAvailability.expensesEntered ? "✓" : "✗"}
              </p>
            </Section>

            {ai?.error && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{ai.error}</p>}
            {ai && !ai.error && (
              <>
                <Section title={`✨ AI Marketing Analyst`}>
                  <p className="mb-3 rounded-lg bg-brand-50 p-3 text-sm">{ai.summary}</p>
                  <h3 className="label">{t.common.fact}</h3>
                  <ul className="mb-3 list-disc space-y-1 pl-5 text-sm">{ai.facts.map((x, i) => <li key={i}>{x}</li>)}</ul>
                  <div className="grid gap-3 md:grid-cols-3">
                    {([[L(lang, "Жақсы нәтижелер", "Что сработало"), ai.wins], [L(lang, "Нашар нәтижелер", "Что не сработало"), ai.problems], [L(lang, "Ұсыныстар", "Рекомендации"), ai.recommendations]] as const).map(([title, items]) => (
                      <div key={title}>
                        <h3 className="label">{title}</h3>
                        <ul className="space-y-2 text-sm">{items.map((x, i) => <li key={i} className="rounded border border-slate-200 p-2">{kindBadge(x.kind)} {x.text}</li>)}</ul>
                      </div>
                    ))}
                  </div>
                </Section>
                <Section title={t.reports.questions}>
                  <dl className="grid gap-3 md:grid-cols-2">
                    {(Object.keys(qLabels) as (keyof AI["answers"])[]).map((k) => (
                      <div key={k} className="rounded-lg border border-slate-200 p-3">
                        <dt className="text-xs font-semibold text-slate-500">{qLabels[k]}</dt>
                        <dd className="mt-1 text-sm">{ai.answers[k]}</dd>
                      </div>
                    ))}
                  </dl>
                </Section>
                {ai.hypotheses.length > 0 && (
                  <Section title={L(lang, "Жаңа гипотезалар", "Новые гипотезы")}>
                    <ul className="space-y-2 text-sm">
                      {ai.hypotheses.map((h, i) => (
                        <li key={i} className="rounded-lg bg-slate-50 p-3"><b>{h.hypothesis}</b><div className="text-xs text-slate-600">ЦА: {h.audience} · {t.creative.pain}: {h.pain} · {h.formats.join(" + ").toUpperCase()}</div></li>
                      ))}
                    </ul>
                    <Link href="/creative" className="mt-2 inline-block text-sm font-semibold text-brand-700">→ Creative Studio</Link>
                  </Section>
                )}
              </>
            )}

            <Section title={t.target.campaigns}>
              <table className="tbl">
                <thead><tr><th>{t.common.name}</th><th className="text-right">{t.kpi.spend}</th><th className="text-right">{t.kpi.leads}</th><th className="text-right">CPL</th><th className="text-right">CTR</th></tr></thead>
                <tbody>{f.campaigns.map((c) => (
                  <tr key={c.metaId}><td>{c.name}</td><td className="text-right">{m(c.spend)}</td><td className="text-right">{c.leads}</td><td className="text-right">{m(c.cpl)}</td><td className="text-right">{fmtPct(c.ctr, lang)}</td></tr>
                ))}</tbody>
              </table>
            </Section>
          </div>
        )}
      </div>
    </div>
  );
}
