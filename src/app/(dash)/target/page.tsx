import Link from "next/link";
import { ensureFresh } from "@/lib/auto-sync";

// First Meta pull on page load can take a while.
export const maxDuration = 60;
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { parseRange } from "@/lib/dates";
import { adTotals, dailySeries, entityRows, breakdownRows, lastSync, hasAnyAdData } from "@/lib/queries";
import { classifyAd, roas } from "@/lib/metrics";
import { fmtMoney, fmtNum, fmtPct, fmtX, fmtDateTime } from "@/lib/format";
import { integrationStatus, isConfigured } from "@/lib/env";
import { L } from "@/lib/l";
import { PageHeader, Kpi, Section, Empty, Badge, NotConnected } from "@/components/ui";
import { RangeFilter } from "@/components/RangeFilter";
import { TimeLine, HBar } from "@/components/charts";
import { SyncMetaButton, ProposeMenu, DecideAction, TargetAnalyst } from "@/components/target-client";
import { LinkAdSelect } from "@/components/creative-forms";
import { ActionButton } from "@/components/forms";
import { syncSheetDailyAction } from "@/app/actions/sales";
import { env } from "@/lib/env";

const verdictTone = { scale: "green", keep: "blue", watch: "amber", pause: "red", learning: "slate" } as const;

export default async function TargetPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { ws, session } = await pageCtx();
  await ensureFresh(ws);
  const { t, lang } = await getT();
  const sp = await searchParams;
  const r = parseRange(sp, ws.timezone);
  const level = (["campaign", "adset", "ad"].includes(sp.level) ? sp.level : "campaign") as "campaign" | "adset" | "ad";
  const [tot, series, rows, ads, ages, genders, platforms, sync, hasAds, pending, history, creatives] = await Promise.all([
    adTotals(ws.id, r.from, r.to),
    dailySeries(ws.id, r.from, r.to),
    entityRows(ws.id, r.from, r.to, level),
    entityRows(ws.id, r.from, r.to, "ad"),
    breakdownRows(ws.id, r.from, r.to, "age"),
    breakdownRows(ws.id, r.from, r.to, "gender"),
    breakdownRows(ws.id, r.from, r.to, "publisher_platform"),
    lastSync(ws.id, integrationStatus().find((s) => s.key === "meta_ads")!.configured ? "meta_ads" : "sheet_daily"),
    hasAnyAdData(ws.id),
    db.select().from(schema.actionRequests).where(and(eq(schema.actionRequests.workspaceId, ws.id), eq(schema.actionRequests.status, "pending"))).orderBy(desc(schema.actionRequests.createdAt)),
    db.select().from(schema.actionRequests).where(eq(schema.actionRequests.workspaceId, ws.id)).orderBy(desc(schema.actionRequests.createdAt)).limit(15),
    db.select({ id: schema.creatives.id, number: schema.creatives.number, title: schema.creatives.title }).from(schema.creatives).where(eq(schema.creatives.workspaceId, ws.id)),
  ]);
  const m = (v: number | null) => fmtMoney(v, lang, ws.currency);
  const locale = lang === "ru" ? "ru-RU" : "kk-KZ";
  const meta = integrationStatus().find((s) => s.key === "meta_ads")!;
  const fromSheet = !meta.configured && !!env.sheetDaily.adsGid && isConfigured("sheet_daily");
  const baseline = { cpl: tot.cpl, ctr: tot.ctr };
  const adsWithVerdict = ads.filter((a) => a.m.impressions > 0).map((a) => ({ ...a, v: classifyAd(a.m, baseline) }));
  const best = [...adsWithVerdict].filter((a) => a.m.leads >= 3).sort((a, b) => (a.m.cpl ?? 1e12) - (b.m.cpl ?? 1e12)).slice(0, 5);
  const liveAds = ads.filter((a) => a.entity.effectiveStatus === "ACTIVE").sort((a, b) => b.m.spend - a.m.spend);
  const worst = adsWithVerdict.filter((a) => a.v.verdict === "pause" || a.v.verdict === "watch").sort((a, b) => b.m.spend - a.m.spend).slice(0, 5);
  const qs = (extra: Record<string, string>) => new URLSearchParams({ ...sp, ...extra }).toString();
  const creativeOpts = creatives.map((c) => ({ id: c.id, label: `ТЗ №${c.number} ${c.title}`.slice(0, 40) }));
  const actionLabel = (a: string, b: number | null) =>
    a === "pause" ? t.target.proposePause : a === "activate" ? t.target.proposeActivate : `${t.target.proposeBudget}: ${m(b)}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.nav.target}
        subtitle={`${r.from} — ${r.to} · ${t.common.lastSync}: ${sync ? fmtDateTime(sync.finishedAt ?? sync.startedAt, lang) + (sync.status === "error" ? " ⚠" : "") : t.common.never}`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <RangeFilter labels={t.range} current={r.key} from={r.from} to={r.to} />
            {fromSheet ? (
              <ActionButton label={`⟳ ${t.common.sync}`} disabled={session.mode === "demo"} action={syncSheetDailyAction} />
            ) : (
              <SyncMetaButton label={t.common.sync} disabled={session.mode === "demo" || !meta.configured} title={session.mode === "demo" ? "DEMO" : undefined} />
            )}
          </div>
        }
      />
      {session.mode === "live" && fromSheet && (
        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          {L(lang,
            "Дереккөз: Google Sheet («Таргет&Продажа»), сіз қолмен енгізген күндік жиынтықтар. Кампания/креатив бойынша бөлінбеген, аудитория бөлімдері жоқ. Тоқтату/бюджет әрекеттері Meta API қосылғанда ғана істейді.",
            "Источник: Google Sheet («Таргет&Продажа»), дневные итоги, внесённые вручную. Без разбивки по кампаниям/креативам и аудиториям. Остановка/бюджет работают только после подключения Meta API.")}
        </p>
      )}
      {session.mode === "live" && !meta.configured && !fromSheet && (
        <NotConnected title={`Meta Ads — ${t.common.notConnected}`} missing={meta.missing} note={L(lang, "Кілттер қосылғанша бұл бетте нақты дерек болмайды.", "Пока ключи не добавлены, реальных данных здесь не будет.")} />
      )}
      {sync?.status === "error" && <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{sync.message}</p>}

      {!hasAds ? (
        <Empty text={t.common.noData} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <Kpi label={t.kpi.spend} value={m(tot.spend)} />
            <Kpi label={t.kpi.impressions} value={fmtNum(tot.impressions, lang)} />
            <Kpi label={t.kpi.reach} value={fmtNum(tot.reach, lang)} hint={L(lang, "күндер қосындысы", "сумма по дням")} />
            <Kpi label={t.kpi.clicks} value={fmtNum(tot.clicks, lang)} />
            <Kpi label="CTR" value={fmtPct(tot.ctr, lang)} />
            <Kpi label="CPC" value={m(tot.cpc)} />
            <Kpi label="CPM" value={m(tot.cpm)} />
            <Kpi label={t.kpi.leads} value={fmtNum(tot.leads, lang)} />
            <Kpi label="CPL" value={m(tot.cpl)} />
            <Kpi label={t.kpi.purchases} value={fmtNum(tot.purchases, lang)} />
            <Kpi label="CPA" value={m(tot.cpa)} />
            <Kpi label={`${t.kpi.revenue} (Meta)`} value={m(tot.purchaseValue ?? null)} hint="pixel / CAPI" />
            <Kpi label="ROAS (Meta)" value={fmtX(tot.purchaseValue ? roas(tot.purchaseValue, tot.spend) : null, lang)} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Section title={`${t.kpi.spend} — ${t.target.dailyTrend}`}>
              <TimeLine data={series} series={[{ key: "spend", label: t.kpi.spend }]} locale={locale} />
            </Section>
            <Section title={`CPL — ${t.target.dailyTrend}`}>
              <TimeLine data={series} series={[{ key: "cpl", label: "CPL" }]} locale={locale} />
            </Section>
          </div>

          <Section
            title={t.target.compare}
            right={
              <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs">
                {(["campaign", "adset", "ad"] as const).map((lv) => (
                  <Link key={lv} href={`/target?${qs({ level: lv })}`} className={`rounded-md px-2.5 py-1 font-medium ${level === lv ? "bg-slate-900 text-white" : "text-slate-600"}`}>
                    {lv === "campaign" ? t.target.campaigns : lv === "adset" ? t.target.adsets : t.target.ads}
                  </Link>
                ))}
              </div>
            }
          >
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <div className="mb-1 text-xs font-semibold text-slate-500">{t.kpi.leads}</div>
                <HBar data={rows.filter((x) => x.m.spend > 0).sort((a, b) => b.m.leads - a.m.leads).slice(0, 10).map((x) => ({ name: x.entity.name.slice(0, 26), v: x.m.leads }))} valueKey="v" label={t.kpi.leads} locale={locale} />
              </div>
              <div>
                <div className="mb-1 text-xs font-semibold text-slate-500">CPL ({ws.currency})</div>
                <HBar data={rows.filter((x) => x.m.cpl != null).sort((a, b) => (a.m.cpl ?? 0) - (b.m.cpl ?? 0)).slice(0, 10).map((x) => ({ name: x.entity.name.slice(0, 26), v: Math.round(x.m.cpl!) }))} valueKey="v" label="CPL" locale={locale} colorIndex={1} />
              </div>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t.common.name}</th>
                    {level !== "campaign" && <th>{level === "adset" ? t.target.campaigns : t.target.adsets}</th>}
                    {level === "adset" && <th>{L(lang, "Аудитория", "Аудитория")}</th>}
                    <th>{t.common.status}</th>
                    {level !== "ad" && <th className="text-right">{L(lang, "Күндік бюджет", "Дневной бюджет")}</th>}
                    <th className="text-right">{t.kpi.spend}</th>
                    <th className="text-right">{t.kpi.impressions}</th>
                    <th className="text-right">CTR</th>
                    <th className="text-right">CPC</th>
                    <th className="text-right">CPM</th>
                    <th className="text-right">{t.kpi.leads}</th>
                    <th className="text-right">CPL</th>
                    {level === "ad" && <th>{L(lang, "Баға", "Оценка")}</th>}
                    {level === "ad" && <th>Creative</th>}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.sort((a, b) => b.m.spend - a.m.spend).map((x) => {
                    const active = x.entity.effectiveStatus === "ACTIVE";
                    const v = level === "ad" ? classifyAd(x.m, baseline) : null;
                    return (
                      <tr key={x.entity.metaId}>
                        <td className="max-w-64 truncate font-medium" title={x.entity.name}>{x.entity.name}</td>
                        {level !== "campaign" && <td className="max-w-48 truncate text-slate-500">{x.parentName}</td>}
                        {level === "adset" && <td className="max-w-56 truncate text-xs text-slate-500">{x.entity.audienceLabel ?? "—"}</td>}
                        <td><Badge tone={active ? "green" : "slate"}>{x.entity.effectiveStatus ?? "—"}</Badge></td>
                        {level !== "ad" && <td className="text-right">{m(x.entity.dailyBudget)}</td>}
                        <td className="text-right">{m(x.m.spend)}</td>
                        <td className="text-right">{fmtNum(x.m.impressions, lang)}</td>
                        <td className="text-right">{fmtPct(x.m.ctr, lang)}</td>
                        <td className="text-right">{m(x.m.cpc)}</td>
                        <td className="text-right">{m(x.m.cpm)}</td>
                        <td className="text-right">{fmtNum(x.m.leads, lang)}</td>
                        <td className="text-right">{m(x.m.cpl)}</td>
                        {v && <td><Badge tone={verdictTone[v.verdict]}>{v.verdict}</Badge></td>}
                        {level === "ad" && <td><LinkAdSelect adMetaId={x.entity.metaId} creativeId={x.entity.creativeId} creatives={creativeOpts} /></td>}
                        <td>
                          {!x.entity.metaId.startsWith("sheet:") && <ProposeMenu level={level} metaId={x.entity.metaId} name={x.entity.name} active={active} currentBudget={x.entity.dailyBudget}
                            labels={{ pause: t.target.proposePause, activate: t.target.proposeActivate, budget: t.target.proposeBudget }} />}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title={`🖼 ${L(lang, "Қазір жүріп тұрған креативтер", "Активные креативы")} (${liveAds.length})`}>
            {liveAds.length === 0 ? <Empty text={t.common.noData} /> : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {liveAds.map((a) => {
                  const v = a.m.impressions > 0 ? classifyAd(a.m, baseline) : null;
                  return (
                    <div key={a.entity.metaId} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                      {a.entity.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={a.entity.thumbnailUrl} alt={a.entity.name} loading="lazy" referrerPolicy="no-referrer" className="aspect-[4/5] w-full bg-slate-100 object-cover" />
                      ) : (
                        <div className="flex aspect-[4/5] w-full items-center justify-center bg-slate-100 text-xs text-slate-400">{L(lang, "Сурет жоқ", "Нет изображения")}</div>
                      )}
                      <div className="space-y-1 p-2.5 text-xs">
                        <div className="truncate font-semibold text-slate-800" title={a.entity.name}>{a.entity.name}</div>
                        <div className="truncate text-slate-500" title={a.parentName ?? ""}>{a.parentName}</div>
                        <div className="flex justify-between text-slate-600"><span>{t.kpi.spend}</span><span className="font-medium">{m(a.m.spend)}</span></div>
                        <div className="flex justify-between text-slate-600"><span>{t.kpi.leads}</span><span className="font-medium">{fmtNum(a.m.leads, lang)}</span></div>
                        <div className="flex justify-between text-slate-600"><span>CPL</span><span className="font-medium">{m(a.m.cpl)}</span></div>
                        <div className="flex justify-between text-slate-600"><span>CTR</span><span className="font-medium">{fmtPct(a.m.ctr, lang)}</span></div>
                        {v && <Badge tone={verdictTone[v.verdict]}>{v.verdict}</Badge>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Section title={`✅ ${t.target.best}`}>
              {best.length === 0 ? <Empty text={t.common.noData} /> : (
                <ul className="space-y-1.5 text-sm">
                  {best.map((a) => (
                    <li key={a.entity.metaId} className="flex justify-between gap-2">
                      <span className="truncate">{a.entity.name}</span>
                      <span className="whitespace-nowrap text-slate-600">CPL {m(a.m.cpl)} · {a.m.leads} {t.kpi.leads.toLowerCase()}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title={`⚠ ${t.target.worst}`}>
              {worst.length === 0 ? <Empty text={t.common.noData} /> : (
                <ul className="space-y-1.5 text-sm">
                  {worst.map((a) => (
                    <li key={a.entity.metaId} className="flex justify-between gap-2">
                      <span className="truncate">{a.entity.name}</span>
                      <span className="whitespace-nowrap text-slate-600">{m(a.m.spend)} · {a.m.leads} · <Badge tone={verdictTone[a.v.verdict]}>{a.v.reason}</Badge></span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-slate-400">{L(lang, "Ереже: CPL орташадан ≥160% немесе 2×CPL жұмсап лид жоқ → pause; CPL ≤70% → scale.", "Правило: CPL ≥160% от среднего или потрачено 2×CPL без лидов → pause; CPL ≤70% → scale.")}</p>
            </Section>
          </div>

          <Section title={t.target.audiences}>
            <div className="grid gap-4 lg:grid-cols-3">
              {[
                [L(lang, "Жас", "Возраст"), ages],
                [L(lang, "Жыныс", "Пол"), genders],
                [L(lang, "Платформа", "Платформа"), platforms],
              ].map(([title, data]) => (
                <div key={title as string}>
                  <div className="mb-1 text-xs font-semibold text-slate-500">{title as string}</div>
                  {(data as typeof ages).length === 0 ? <Empty text={t.common.noData} /> : (
                    <table className="tbl">
                      <thead><tr><th /><th className="text-right">{t.kpi.spend}</th><th className="text-right">{t.kpi.leads}</th><th className="text-right">CPL</th></tr></thead>
                      <tbody>
                        {(data as typeof ages).map((b) => (
                          <tr key={b.value}><td>{b.value}</td><td className="text-right">{m(b.spend)}</td><td className="text-right">{b.leads}</td><td className="text-right">{m(b.cpl)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ))}
            </div>
          </Section>
        </>
      )}

      <Section title={`🔒 ${t.target.pendingActions}`}>
        <p className="mb-3 text-xs text-slate-500">
          {L(lang,
            "AI немесе сіз ұсынған әрекет Meta-ға тек сіз растау сөзін тергеннен кейін жіберіледі (тоқтату/іске қосу үшін CONFIRM, бюджет үшін жаңа сома).",
            "Действие, предложенное AI или вами, отправляется в Meta только после ввода слова подтверждения (CONFIRM для остановки/запуска, новая сумма для бюджета).")}
        </p>
        {pending.length === 0 ? <Empty text={t.common.noData} /> : (
          <div className="space-y-2">
            {pending.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
                <div className="text-sm">
                  <Badge tone={p.source === "ai" ? "blue" : "slate"}>{p.source.toUpperCase()}</Badge>{" "}
                  <b>{actionLabel(p.action, p.newDailyBudget)}</b> — {p.level}: {p.targetName}
                  {p.reason && <div className="mt-0.5 text-xs text-slate-500">{p.reason}</div>}
                </div>
                <DecideAction id={p.id} expected={p.action === "set_daily_budget" ? String(Math.round(p.newDailyBudget ?? 0)) : "CONFIRM"}
                  labels={{ confirm: t.common.confirm, reject: t.common.reject, type: t.target.typeToConfirm }} />
              </div>
            ))}
          </div>
        )}
        {history.filter((h) => h.status !== "pending").length > 0 && (
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer text-slate-500">{L(lang, "Тарих", "История")}</summary>
            <ul className="mt-2 space-y-1">
              {history.filter((h) => h.status !== "pending").map((h) => (
                <li key={h.id}>
                  {fmtDateTime(h.decidedAt, lang)} · {h.status} · {actionLabel(h.action, h.newDailyBudget)} · {h.targetName} · {h.decidedBy} {h.result && h.result !== "ok" ? `· ${h.result}` : ""}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>

      {isConfigured("llm") && (
      <Section title={`✨ ${t.target.aiAnalyst}`}>
        <TargetAnalyst
          from={r.from}
          to={r.to}
          ready={isConfigured("llm") && hasAds}
          labels={{ run: t.target.runAnalysis, keyNeeded: t.common.keyNeeded, fact: t.common.fact, assumption: t.common.assumption,
            proposalsNote: L(lang, "AI ұсынған әрекеттер жоғарыдағы «Растауды күтетін әрекеттер» тізіміне қосылды.", "Действия, предложенные AI, добавлены в список «Ожидают подтверждения» выше.") }}
          questions={lang === "ru" ? {
            best_campaign: "Какая кампания работает лучше?", wasting_budget: "Что тратит бюджет без результата?", best_audience: "Какая аудитория эффективна?",
            what_to_pause: "Что остановить?", what_to_scale: "Что масштабировать?", audiences_to_test: "Какие аудитории тестировать?", budget_strategy: "Стратегия бюджета",
          } : {
            best_campaign: "Қай кампания жақсы жұмыс істеп жатыр?", wasting_budget: "Қай кампания бюджетті нәтижесіз жұмсап жатыр?", best_audience: "Қай аудитория тиімді?",
            what_to_pause: "Нені тоқтату керек?", what_to_scale: "Нені масштабтауға болады?", audiences_to_test: "Қандай жаңа аудиторияны тестілеу керек?", budget_strategy: "Бюджет стратегиясы",
          }}
        />
      </Section>
      )}
    </div>
  );
}
