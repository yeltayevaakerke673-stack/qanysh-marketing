import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { isConfigured } from "@/lib/env";
import { fmtNum, fmtDateTime } from "@/lib/format";
import { L } from "@/lib/l";
import { PageHeader, Section, Empty, Badge } from "@/components/ui";
import { ActionButton } from "@/components/forms";
import { IgScreenshotForm } from "@/components/ig-forms";
import { analyzeIgAccount, fetchIgAccount, markIdeaAdopted, deleteIgAccount } from "@/app/actions/instagram";
import { catLabels } from "@/lib/ig-labels";

const KEYS = ["positioning", "offering", "contentStrategy", "reelsStrategy", "postTopics", "visualStyle", "offers", "cta", "engagement", "strengths", "weaknesses", "uniqueTactics", "ideasToAdapt"] as const;
type Sec = { text: string; basis: string };

export default async function IgAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { ws, session } = await pageCtx();
  const { t, lang } = await getT();
  const { id } = await params;
  const acc = await db.query.igAccounts.findFirst({ where: and(eq(schema.igAccounts.id, Number(id)), eq(schema.igAccounts.workspaceId, ws.id)) });
  if (!acc) notFound();
  const aid = acc.id;
  const [snap, media, analysis, uploads] = await Promise.all([
    db.query.igSnapshots.findFirst({ where: eq(schema.igSnapshots.accountId, aid), orderBy: desc(schema.igSnapshots.fetchedAt) }),
    db.select().from(schema.igMedia).where(eq(schema.igMedia.accountId, aid)).orderBy(desc(schema.igMedia.timestamp)).limit(30),
    db.query.igAnalyses.findFirst({ where: eq(schema.igAnalyses.accountId, aid), orderBy: desc(schema.igAnalyses.createdAt) }),
    db.select().from(schema.igUploads).where(eq(schema.igUploads.accountId, aid)),
  ]);
  const r = analysis?.result as (Record<(typeof KEYS)[number], Sec> & { ideas: { idea: string; howToAdaptForQanysh: string }[]; limitations: string }) | undefined;
  const basisTone = (b: string) => (b === "insufficient_data" ? "amber" : b === "screenshots" ? "blue" : "green");
  const anId = analysis?.id;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`@${acc.username}`}
        subtitle={catLabels(lang)[acc.category]}
        right={
          <div className="flex flex-wrap gap-2">
            <a href={acc.url} target="_blank" rel="noreferrer" className="btn-secondary">Instagram ↗</a>
            <ActionButton label={t.ig.fetch} disabled={session.mode === "demo" || !isConfigured("instagram")} action={async () => { "use server"; return fetchIgAccount(aid); }} />
            <ActionButton className="btn-primary" label={`✨ ${t.ig.analyze}`} disabled={!isConfigured("llm")} title={isConfigured("llm") ? undefined : "ANTHROPIC_API_KEY"} action={async () => { "use server"; return analyzeIgAccount(aid); }} />
            <ActionButton label={t.common.delete} confirmText="Delete?" action={async () => { "use server"; return deleteIgAccount(aid); }} />
          </div>
        }
      />
      <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">{t.ig.apiLimit}</p>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title={L(lang, "Ашық профиль деректері", "Публичные данные профиля")} className="lg:col-span-2">
          {snap && !snap.error ? (
            <div className="space-y-2 text-sm">
              <div className="flex flex-wrap gap-4">
                <span>{t.ig.followers}: <b>{fmtNum(snap.followers, lang)}</b></span>
                <span>{t.ig.posts}: <b>{fmtNum(snap.mediaCount, lang)}</b></span>
                <span>Following: <b>{fmtNum(snap.follows, lang)}</b></span>
                <Badge tone={snap.source === "demo" ? "amber" : "green"}>{snap.source} · {fmtDateTime(snap.fetchedAt, lang)}</Badge>
              </div>
              {snap.biography && <p className="whitespace-pre-line text-slate-700">{snap.biography}</p>}
              {snap.website && <p className="text-xs text-slate-500">{snap.website}</p>}
            </div>
          ) : snap?.error ? (
            <p className="text-sm text-rose-700">{snap.error}</p>
          ) : (
            <Empty text={t.common.noData} />
          )}
        </Section>
        <Section title={t.ig.upload}>
          <p className="mb-2 text-xs text-slate-500">{L(lang, "Скриншоттар визуал стилін, сторис пен Reels-ті бағалауға көмектеседі.", "Скриншоты помогают оценить визуал, сторис и Reels.")} ({uploads.length})</p>
          <IgScreenshotForm accountId={aid} l={{ upload: t.ig.upload, note: L(lang, "Не көрсетілген (мыс. сторис, reels статистикасы)", "Что на скриншоте (напр. сторис, статистика reels)") }} />
        </Section>
      </div>

      <Section title={`✨ AI — 13 ${L(lang, "пункт", "пунктов")}`} right={analysis && <span className="text-xs text-slate-500">{fmtDateTime(analysis.createdAt, lang)} · {t.common.source}: {analysis.dataSources.join(", ")}</span>}>
        {!r ? <Empty text={t.common.noData} /> : (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              {KEYS.map((k, i) => (
                <div key={k} className="rounded-lg border border-slate-200 p-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-500">{i + 1}. {t.ig.sections[i]}</span>
                    <Badge tone={basisTone(r[k]?.basis)}>{r[k]?.basis}</Badge>
                  </div>
                  <p className="whitespace-pre-line text-sm text-slate-800">{r[k]?.text}</p>
                </div>
              ))}
            </div>
            {r.ideas?.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-3">
                  <h3 className="h2">{L(lang, "Бізге бейімдеуге болатын идеялар", "Идеи для адаптации")}</h3>
                  <span className="text-xs text-slate-500">{L(lang, "Қолданылған", "Применено")}: {analysis!.ideasAdopted}</span>
                  <ActionButton label="+1" className="btn-secondary px-2 py-0.5 text-xs" action={async () => { "use server"; return markIdeaAdopted(anId!, 1); }} />
                  <ActionButton label="−1" className="btn-secondary px-2 py-0.5 text-xs" action={async () => { "use server"; return markIdeaAdopted(anId!, -1); }} />
                </div>
                <ul className="space-y-2">
                  {r.ideas.map((x, i) => (
                    <li key={i} className="rounded-lg bg-brand-50 p-3 text-sm"><b>{x.idea}</b><div className="text-slate-700">{x.howToAdaptForQanysh}</div></li>
                  ))}
                </ul>
              </div>
            )}
            {r.limitations && <p className="text-xs text-slate-500">⚠ {r.limitations}</p>}
          </div>
        )}
      </Section>

      <Section title={L(lang, "Соңғы посттар (API)", "Последние посты (API)")}>
        {media.length === 0 ? <Empty text={t.common.noData} /> : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>{t.common.date}</th><th>Type</th><th>Caption</th><th className="text-right">Likes</th><th className="text-right">Comments</th></tr></thead>
              <tbody>
                {media.map((m) => (
                  <tr key={m.id}>
                    <td className="text-xs">{fmtDateTime(m.timestamp, lang)}</td>
                    <td className="text-xs">{m.productType ?? m.mediaType}</td>
                    <td className="max-w-md truncate text-xs" title={m.caption ?? ""}>{m.permalink ? <a href={m.permalink} target="_blank" rel="noreferrer" className="hover:underline">{m.caption ?? "—"}</a> : (m.caption ?? "—")}</td>
                    <td className="text-right">{fmtNum(m.likeCount, lang)}</td>
                    <td className="text-right">{fmtNum(m.commentsCount, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
