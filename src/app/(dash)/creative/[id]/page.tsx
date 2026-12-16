import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { isConfigured } from "@/lib/env";
import { creativePerformance } from "@/lib/queries";
import { addDays, todayIn } from "@/lib/dates";
import { fmtMoney, fmtNum, fmtPct, fmtX } from "@/lib/format";
import { L } from "@/lib/l";
import { PageHeader, Section, Badge, Kpi } from "@/components/ui";
import { CreativeEditor } from "@/components/CreativeEditor";
import { ActionButton } from "@/components/forms";
import { UploadAssetForm, AchievementForm } from "@/components/creative-forms";
import { setCreativeStatus } from "@/app/actions/creative";
import type { CompositionConfig } from "@/lib/creative/types";

export default async function CreativeDetail({ params }: { params: Promise<{ id: string }> }) {
  const { ws } = await pageCtx();
  const { t, lang } = await getT();
  const { id } = await params;
  const c = await db.query.creatives.findFirst({ where: and(eq(schema.creatives.id, Number(id)), eq(schema.creatives.workspaceId, ws.id)) });
  if (!c) notFound();
  const today = todayIn(ws.timezone);
  const [variants, assets, achievements, ads, perf] = await Promise.all([
    db.select().from(schema.creativeVariants).where(eq(schema.creativeVariants.creativeId, c.id)).orderBy(asc(schema.creativeVariants.version)),
    db.select({ id: schema.assets.id, kind: schema.assets.kind, name: schema.assets.name, consentConfirmed: schema.assets.consentConfirmed }).from(schema.assets).where(eq(schema.assets.workspaceId, ws.id)),
    db.select().from(schema.achievements).where(eq(schema.achievements.workspaceId, ws.id)),
    db.select().from(schema.ads).where(and(eq(schema.ads.workspaceId, ws.id), eq(schema.ads.creativeId, c.id))),
    creativePerformance(ws.id, addDays(today, -89), today),
  ]);
  const p = perf.get(c.id);
  const m = (v: number | null | undefined) => fmtMoney(v ?? null, lang, ws.currency);
  const cid = c.id;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`ТЗ №${c.number} — ${c.title}`}
        subtitle={c.createdBy === "ai" ? "AI" : undefined}
        right={
          <div className="flex items-center gap-2">
            <Badge tone={c.status === "approved" ? "green" : c.status === "in_ads" ? "blue" : "slate"}>{c.status}</Badge>
            {c.status !== "approved" && c.status !== "in_ads" && (
              <ActionButton className="btn-primary" label={`✓ ${t.common.approve}`} action={async () => { "use server"; return setCreativeStatus(cid, "approved"); }} />
            )}
            <ActionButton label={L(lang, "Архив", "В архив")} action={async () => { "use server"; return setCreativeStatus(cid, "archived"); }} />
          </div>
        }
      />

      <Section>
        <dl className="grid gap-3 text-sm md:grid-cols-2">
          {[
            [t.creative.audience, c.audience],
            [t.creative.pain, c.pain],
            [t.creative.hypothesis, c.hypothesis],
            [t.creative.keyIdea, c.keyIdea],
            [t.creative.visual, c.visualConcept],
            [t.creative.copy, [c.copy.headline, c.copy.subheadline, c.copy.body, c.copy.cta].filter(Boolean).join(" · ")],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="label">{k}</dt>
              <dd className="whitespace-pre-line text-slate-800">{v || "—"}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <CreativeEditor
        variants={variants.map((v) => ({ id: v.id, format: v.format, version: v.version, config: v.config as unknown as CompositionConfig, backgroundPrompt: v.backgroundPrompt }))}
        assets={assets}
        achievements={achievements.map((a) => ({ id: a.id, studentName: a.studentName, result: a.result, verified: a.verified, consentConfirmed: a.consentConfirmed }))}
        imageReady={isConfigured("image")}
        labels={{
          post: t.creative.post, story: t.creative.story, headline: t.creative.headline, subheadline: t.creative.subheadline, body: t.creative.body,
          cta: t.creative.cta, footer: t.creative.footer, layout: t.creative.layout, colors: t.creative.colors, background: t.creative.background,
          genBackground: t.creative.genBackground, logo: t.creative.logo, photos: t.creative.photos, position: t.creative.position, save: t.common.save,
          newVariant: t.creative.newVariant, download: t.common.download, textNote: t.creative.textNote, consentRequired: t.creative.consentRequired,
          achievements: t.creative.achievements, keyNeeded: t.common.keyNeeded,
        }}
      />

      <Section title={`${t.creative.performance} (90 ${L(lang, "күн", "дней")})`}>
        {p ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Kpi label={t.kpi.spend} value={m(p.spend)} />
            <Kpi label={t.kpi.impressions} value={fmtNum(p.impressions, lang)} />
            <Kpi label="CTR" value={fmtPct(p.ctr, lang)} />
            <Kpi label="CPC" value={m(p.cpc)} />
            <Kpi label="CPL" value={m(p.cpl)} />
            <Kpi label={t.kpi.leads} value={fmtNum(p.leads, lang)} />
            <Kpi label={t.kpi.salesCount} value={fmtNum(p.sales, lang)} />
            <Kpi label={t.kpi.revenue} value={m(p.revenue)} />
            <Kpi label="ROAS" value={fmtX(p.roas, lang)} />
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            {L(lang, "Бұл креатив әлі Meta жарнамасымен байланыстырылмаған. Target → Жарнамалар кестесінде байланыстырыңыз.", "Креатив ещё не связан с объявлением Meta. Свяжите его в Таргет → Объявления.")}
          </p>
        )}
        {ads.length > 0 && <p className="mt-2 text-xs text-slate-500">Meta ads: {ads.map((a) => a.name).join(", ")}</p>}
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={L(lang, "Фото / логотип / фон жүктеу", "Загрузить фото / логотип / фон")}>
          <UploadAssetForm
            l={{
              upload: L(lang, "Жүктеу", "Загрузить"),
              consent: L(lang, "Ата-анасының жазбаша рұқсаты бар (фото жарнамада қолданыла алады)", "Есть письменное согласие родителей (фото можно использовать в рекламе)"),
              consentNote: L(lang, "Рұқсат туралы ескертпе (кім, қашан)", "Заметка о согласии (кто, когда)"),
            }}
          />
        </Section>
        <Section title={t.creative.achievements}>
          <AchievementForm
            photos={assets.filter((a) => a.kind === "photo" && a.consentConfirmed)}
            l={{
              save: t.common.save, studentName: L(lang, "Оқушының аты", "Имя ученика"), grade: L(lang, "Сынып", "Класс"), school: L(lang, "Мектеп", "Школа"),
              result: L(lang, "Нәтиже (мыс. Алтын, қалалық олимпиада)", "Результат (напр. Золото, городская олимпиада)"),
              verified: L(lang, "Нәтиже расталды (диплом/сертификат бар)", "Результат подтверждён (есть диплом/сертификат)"),
              consent: L(lang, "Ата-анасының рұқсаты бар", "Есть согласие родителей"), note: L(lang, "Ескертпе", "Заметка"),
            }}
          />
        </Section>
      </div>
    </div>
  );
}
