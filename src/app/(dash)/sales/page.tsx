import { and, between, desc, eq, gte, lte, inArray } from "drizzle-orm";
import { ensureFresh } from "@/lib/auto-sync";

// First Meta pull on page load can take a while.
export const maxDuration = 60;
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { parseRange } from "@/lib/dates";
import { overview, salesByCampaign, dailySeries, lastSync } from "@/lib/queries";
import { integrationStatus } from "@/lib/env";
import { fmtMoney, fmtNum, fmtPct, fmtX, fmtDateTime } from "@/lib/format";
import { L } from "@/lib/l";
import { PageHeader, Section, Kpi, Empty, Badge, NotConnected } from "@/components/ui";
import { RangeFilter } from "@/components/RangeFilter";
import { Funnel, TimeLine } from "@/components/charts";
import { ActionButton, ActionForm } from "@/components/forms";
import { syncSheetsAction, syncSheetDailyAction, addExpense, deleteExpense } from "@/app/actions/sales";

export default async function SalesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { ws, session } = await pageCtx();
  await ensureFresh(ws);
  const { t, lang } = await getT();
  const r = parseRange(await searchParams, ws.timezone);
  const from = new Date(`${r.from}T00:00:00+05:00`), to = new Date(`${r.to}T23:59:59.999+05:00`);
  const [o, byCamp, series, sync, leads, sales, expenses, camps] = await Promise.all([
    overview(ws.id, r.from, r.to),
    salesByCampaign(ws.id, r.from, r.to),
    dailySeries(ws.id, r.from, r.to),
    lastSync(ws.id, integrationStatus().find((s) => s.key === "sheet_daily")?.configured ? "sheet_daily" : "google_sheets"),
    db.select().from(schema.leads).where(and(eq(schema.leads.workspaceId, ws.id), gte(schema.leads.createdAt, from), lte(schema.leads.createdAt, to))).orderBy(desc(schema.leads.createdAt)).limit(100),
    db.select({ s: schema.sales, l: schema.leads }).from(schema.sales).leftJoin(schema.leads, eq(schema.sales.leadId, schema.leads.id))
      .where(and(eq(schema.sales.workspaceId, ws.id), gte(schema.sales.soldAt, from), lte(schema.sales.soldAt, to), inArray(schema.sales.paymentStatus, ["paid", "partial", "pending", "refunded"])))
      .orderBy(desc(schema.sales.soldAt)).limit(100),
    db.select().from(schema.expenses).where(and(eq(schema.expenses.workspaceId, ws.id), between(schema.expenses.date, r.from, r.to))).orderBy(desc(schema.expenses.date)),
    db.select().from(schema.adCampaigns).where(eq(schema.adCampaigns.workspaceId, ws.id)),
  ]);
  const cName = new Map(camps.map((c) => [c.metaId, c.name]));
  const m = (v: number | null) => fmtMoney(v, lang, ws.currency);
  const k = o.kpis;
  const sheets = integrationStatus().find((s) => s.key === "google_sheets")!;
  const daily = integrationStatus().find((s) => s.key === "sheet_daily")!;
  const locale = lang === "ru" ? "ru-RU" : "kk-KZ";

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.nav.sales}
        subtitle={`${r.from} — ${r.to} · Sheets ${t.common.lastSync}: ${sync ? fmtDateTime(sync.finishedAt ?? sync.startedAt, lang) + (sync.status === "error" ? " ⚠" : "") : t.common.never}`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <RangeFilter labels={t.range} current={r.key} from={r.from} to={r.to} />
            {daily.configured ? (
              <ActionButton label={`⟳ ${t.sales.sheetsSync}`} disabled={session.mode === "demo"} action={syncSheetDailyAction} />
            ) : (
              <ActionButton label={`⟳ ${t.sales.sheetsSync}`} disabled={session.mode === "demo" || !sheets.configured} action={syncSheetsAction} />
            )}
          </div>
        }
      />
      {session.mode === "live" && daily.configured && (
        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{L(lang, "Лидтер мен сатылымдар Google Sheet-тегі күндік жиынтықтан алынады: олар кампанияға немесе креативке бөлінбейді (атрибуция белгісіз), сондықтан ROAS кампания бойынша есептелмейді.", "Лиды и продажи берутся из дневных итогов Google Sheet: они не распределяются по кампаниям и креативам (атрибуция неизвестна), поэтому ROAS по кампаниям не считается.")}</p>
      )}
      {session.mode === "live" && !sheets.configured && !daily.configured && <NotConnected title={`Google Sheets — ${t.common.notConnected}`} missing={sheets.missing} />}
      {sync?.status === "error" && <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{sync.message}</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi label={t.kpi.spend} value={m(k.spend)} hint="Meta Ads" />
        <Kpi label={t.kpi.leadsCrm} value={fmtNum(k.leadsCrm, lang)} hint="Sheets / CRM" />
        <Kpi label={t.kpi.salesCount} value={fmtNum(k.sales, lang)} hint="Sheets / CRM" />
        <Kpi label={t.kpi.revenue} value={m(k.revenue)} hint="Sheets / CRM" />
        <Kpi label="CPL" value={m(k.cpl)} hint={L(lang, "автоматты есеп", "авторасчёт")} />
        <Kpi label="CPA" value={m(k.cps)} hint={L(lang, "автоматты есеп", "авторасчёт")} />
        <Kpi label="ROAS" value={fmtX(k.roas, lang)} hint={L(lang, "атрибуцияланған түсім / шығын", "атриб. выручка / расход")} />
        <Kpi label={t.kpi.profit} value={m(k.profit)} hint={k.profit == null ? t.kpi.profitNeedsExpenses : undefined} tone={k.profit == null ? "muted" : k.profit >= 0 ? "good" : "bad"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={t.sales.funnel}>
          <Funnel
            locale={locale}
            stages={[
              { label: t.sales.stages[0], value: o.hasAds ? o.ads.impressions : null },
              { label: t.sales.stages[1], value: o.hasAds ? o.ads.clicks : null },
              { label: t.sales.stages[2], value: o.crm.hasLeadSource ? o.crm.leads : null },
              { label: t.sales.stages[3], value: o.crm.hasLeadSource ? o.crm.qualified : null },
              { label: t.sales.stages[4], value: o.crm.hasLeadSource ? o.crm.contacted : null },
              { label: t.sales.stages[5], value: o.crm.hasSalesSource ? o.crm.sales : null },
            ]}
          />
          <div className="mt-2 text-sm">{t.sales.stages[6]}: <b>{m(k.revenue)}</b> · {t.kpi.conversion}: <b>{fmtPct(k.conversion, lang)}</b></div>
          <p className="mt-2 text-xs text-slate-500">
            {L(lang, "Атрибуция белгісіз лидтер", "Лиды с неизвестной атрибуцией")}: <b>{o.crm.unknownAttribution}</b>.{" "}
            {L(lang, "ROAS тек кампаниясы анықталған сатылымдар бойынша есептеледі.", "ROAS считается только по продажам с известной кампанией.")}
          </p>
        </Section>
        <Section title={`${t.kpi.revenue} — ${t.target.dailyTrend}`}>
          {o.crm.hasSalesSource ? <TimeLine data={series} series={[{ key: "revenue", label: t.kpi.revenue }]} locale={locale} /> : <Empty text={t.common.noData} />}
        </Section>
      </div>

      <Section title={t.sales.byCampaign}>
        {byCamp.length === 0 ? <Empty text={t.common.noData} /> : (
          <table className="tbl">
            <thead><tr><th>{t.target.campaigns}</th><th className="text-right">{t.kpi.spend}</th><th className="text-right">{t.kpi.salesCount}</th><th className="text-right">{t.kpi.revenue}</th><th className="text-right">CPA</th><th className="text-right">ROAS</th></tr></thead>
            <tbody>
              {byCamp.map((c) => (
                <tr key={c.campaignMetaId ?? "u"}>
                  <td className={c.name ? "" : "italic text-amber-700"}>{c.name ?? t.sales.attributionUnknown}</td>
                  <td className="text-right">{m(c.spend)}</td>
                  <td className="text-right">{fmtNum(c.sales, lang)}</td>
                  <td className="text-right">{m(c.revenue)}</td>
                  <td className="text-right">{m(c.spend != null && c.sales ? c.spend / c.sales : null)}</td>
                  <td className="text-right">{fmtX(c.roas, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section title={`${t.sales.leadsTable} (≤100)`}>
          {leads.length === 0 ? <Empty text={t.common.noData} /> : (
            <div className="max-h-96 overflow-auto">
              <table className="tbl">
                <thead><tr><th>{t.common.date}</th><th>{t.common.name}</th><th>{t.target.campaigns}</th><th>{t.sales.attribution}</th><th>{t.common.status}</th></tr></thead>
                <tbody>
                  {leads.map((l) => (
                    <tr key={l.id}>
                      <td className="text-xs">{fmtDateTime(l.createdAt, lang)}</td>
                      <td>{l.name ?? l.externalId}</td>
                      <td className="max-w-40 truncate text-xs">{l.campaignMetaId ? (cName.get(l.campaignMetaId) ?? l.campaignMetaId) : "—"}</td>
                      <td><Badge tone={l.attribution === "unknown" ? "amber" : "green"}>{l.attribution === "unknown" ? t.common.unknown : l.attribution}</Badge></td>
                      <td className="text-xs">{l.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
        <Section title={`${t.sales.salesTable} (≤100)`}>
          {sales.length === 0 ? <Empty text={t.common.noData} /> : (
            <div className="max-h-96 overflow-auto">
              <table className="tbl">
                <thead><tr><th>{t.common.date}</th><th>{t.common.name}</th><th className="text-right">{L(lang, "Сома", "Сумма")}</th><th>{L(lang, "Төлем", "Оплата")}</th><th>{t.target.campaigns}</th></tr></thead>
                <tbody>
                  {sales.map(({ s, l }) => (
                    <tr key={s.id}>
                      <td className="text-xs">{fmtDateTime(s.soldAt, lang)}</td>
                      <td>{l?.name ?? s.externalId}</td>
                      <td className="text-right">{m(s.amount)}</td>
                      <td><Badge tone={s.paymentStatus === "paid" ? "green" : s.paymentStatus === "refunded" ? "red" : "amber"}>{s.paymentStatus}</Badge></td>
                      <td className="max-w-40 truncate text-xs">{l?.campaignMetaId ? cName.get(l.campaignMetaId) : <span className="text-amber-700">{t.common.unknown}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>

      <Section title={t.sales.expenses}>
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <ActionForm action={addExpense} submit={t.sales.addExpense}>
            <input type="date" name="date" className="input" required defaultValue={r.to} />
            <input name="category" className="input" placeholder={L(lang, "Санат (жалға алу, мұғалімдер...)", "Категория (аренда, преподаватели...)")} required />
            <input name="amount" className="input" placeholder={ws.currency} inputMode="decimal" required />
            <input name="note" className="input" placeholder={L(lang, "Ескертпе", "Заметка")} />
          </ActionForm>
          {expenses.length === 0 ? <Empty text={t.kpi.profitNeedsExpenses} /> : (
            <table className="tbl">
              <thead><tr><th>{t.common.date}</th><th>{L(lang, "Санат", "Категория")}</th><th className="text-right">{L(lang, "Сома", "Сумма")}</th><th /></tr></thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td>{e.date}</td><td>{e.category}</td><td className="text-right">{m(e.amount)}</td>
                    <td><ActionButton label="×" className="btn-secondary px-2 py-0.5 text-xs" action={async () => { "use server"; return deleteExpense(e.id); }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Section>
    </div>
  );
}
