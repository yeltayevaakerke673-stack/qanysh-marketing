import { pageCtx } from "@/lib/workspace";
import { ensureFresh } from "@/lib/auto-sync";

// First Meta pull on page load can take a while.
export const maxDuration = 60;
import { getT } from "@/lib/i18n-server";
import { parseRange } from "@/lib/dates";
import { overview, dailySeries, salesByCampaign, lastSync } from "@/lib/queries";
import { fmtMoney, fmtNum, fmtPct, fmtX, fmtDateTime } from "@/lib/format";
import { PageHeader, Kpi, Section, Empty } from "@/components/ui";
import { RangeFilter } from "@/components/RangeFilter";
import { TimeLine, Funnel } from "@/components/charts";
import { integrationStatus } from "@/lib/env";

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { ws, session } = await pageCtx();
  await ensureFresh(ws);
  const { t, lang } = await getT();
  const r = parseRange(await searchParams, ws.timezone);
  const [o, series, byCamp, metaSync, sheetSync] = await Promise.all([
    overview(ws.id, r.from, r.to),
    dailySeries(ws.id, r.from, r.to),
    salesByCampaign(ws.id, r.from, r.to),
    lastSync(ws.id, "meta_ads"),
    lastSync(ws.id, "google_sheets"),
  ]);
  const k = o.kpis;
  const m = (v: number | null) => fmtMoney(v, lang, ws.currency);
  const locale = lang === "ru" ? "ru-RU" : "kk-KZ";
  const status = integrationStatus();
  const live = session.mode === "live";
  const syncHint = (s: Awaited<ReturnType<typeof lastSync>>) => (s ? fmtDateTime(s.finishedAt ?? s.startedAt, lang) : t.common.never);

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.nav.overview}
        subtitle={`${r.from} — ${r.to}`}
        right={<RangeFilter labels={t.range} current={r.key} from={r.from} to={r.to} />}
      />

      {live && (
        <div className="flex flex-wrap gap-2 text-xs">
          {status
            .filter((s) => ["meta_ads", "sheet_daily"].includes(s.key) || (["google_sheets", "instagram", "llm", "image"].includes(s.key) && s.configured))
            .map((s) => (
              <span key={s.key} className={`badge ${s.configured ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}>
                {s.key}: {s.configured ? t.common.connected : t.common.notConnected}
              </span>
            ))}
          <span className="badge bg-slate-100 text-slate-600">Meta {t.common.lastSync}: {syncHint(metaSync)}</span>
          <span className="badge bg-slate-100 text-slate-600">Sheets {t.common.lastSync}: {syncHint(sheetSync)}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Kpi label={t.kpi.budget} value={m(k.budget)} hint={k.budget == null ? t.common.noData : "daily budget × days"} />
        <Kpi label={t.kpi.spend} value={m(k.spend)} hint={k.spend == null ? t.common.noData : "Meta Ads"} />
        <Kpi label={t.kpi.leadsMeta} value={fmtNum(k.leadsMeta, lang)} hint="Meta Ads" />
        <Kpi label={t.kpi.leadsCrm} value={fmtNum(k.leadsCrm, lang)} hint="Sheets / CRM" />
        <Kpi label={t.kpi.qualifiedLeads} value={fmtNum(k.qualified, lang)} />
        <Kpi label={t.kpi.salesCount} value={fmtNum(k.sales, lang)} />
        <Kpi label={t.kpi.conversion} value={fmtPct(k.conversion, lang)} />
        <Kpi label={t.kpi.cpl} value={m(k.cpl)} />
        <Kpi label={t.kpi.cps} value={m(k.cps)} />
        <Kpi label={t.kpi.revenue} value={m(k.revenue)} />
        <Kpi label={t.kpi.roas} value={fmtX(k.roas, lang)} hint="attributed revenue / spend" />
        <Kpi label={t.kpi.profit} value={m(k.profit)} hint={k.profit == null ? t.kpi.profitNeedsExpenses : undefined} tone={k.profit != null ? (k.profit >= 0 ? "good" : "bad") : "muted"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={`${t.kpi.spend} — ${t.target.dailyTrend}`}>
          {o.hasAds ? <TimeLine data={series} series={[{ key: "spend", label: t.kpi.spend }]} locale={locale} /> : <Empty text={t.common.noData} />}
        </Section>
        <Section title={`${t.kpi.leads} / ${t.kpi.salesCount}`}>
          {o.hasAds || o.crm.hasLeadSource ? (
            <TimeLine
              data={series}
              series={[
                { key: "metaLeads", label: t.kpi.leadsMeta },
                { key: "crmLeads", label: t.kpi.leadsCrm },
                { key: "sales", label: t.kpi.salesCount },
              ]}
              locale={locale}
            />
          ) : (
            <Empty text={t.common.noData} />
          )}
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={t.sales.funnel}>
          <Funnel
            locale={locale}
            stages={[
              { label: t.sales.stages[0], value: o.hasAds ? o.ads.impressions : null },
              { label: t.sales.stages[1], value: o.hasAds ? o.ads.clicks : null },
              { label: t.sales.stages[2], value: o.crm.hasLeadSource ? o.crm.leads : o.hasAds ? o.ads.leads : null },
              { label: t.sales.stages[3], value: o.crm.hasLeadSource ? o.crm.qualified : null },
              { label: t.sales.stages[4], value: o.crm.hasLeadSource ? o.crm.contacted : null },
              { label: t.sales.stages[5], value: o.crm.hasSalesSource ? o.crm.sales : null },
            ]}
          />
          <div className="mt-3 text-sm text-slate-600">
            {t.sales.stages[6]}: <b>{m(k.revenue)}</b>
            {o.crm.unknownAttribution > 0 && (
              <span className="ml-2 text-xs text-amber-700">
                · {t.sales.attributionUnknown}: {o.crm.unknownAttribution}
              </span>
            )}
          </div>
        </Section>
        <Section title={t.sales.byCampaign}>
          {byCamp.length === 0 ? (
            <Empty text={t.common.noData} />
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t.target.campaigns}</th>
                  <th className="text-right">{t.kpi.salesCount}</th>
                  <th className="text-right">{t.kpi.revenue}</th>
                  <th className="text-right">{t.kpi.roas}</th>
                </tr>
              </thead>
              <tbody>
                {byCamp.map((c) => (
                  <tr key={c.campaignMetaId ?? "unknown"}>
                    <td className={c.name ? "" : "italic text-amber-700"}>{c.name ?? t.sales.attributionUnknown}</td>
                    <td className="text-right">{fmtNum(c.sales, lang)}</td>
                    <td className="text-right">{m(c.revenue)}</td>
                    <td className="text-right">{fmtX(c.roas, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>
    </div>
  );
}
