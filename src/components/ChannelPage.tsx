import Link from "next/link";
import type { ChannelKey } from "@/db/schema";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { isConfigured } from "@/lib/env";
import { L } from "@/lib/l";
import { fmtDateTime } from "@/lib/format";
import { getBrief, listIdeas } from "@/lib/channels/data";
import { CHANNEL_DEFAULTS } from "@/lib/channels/defaults";
import { PageHeader, Section, NotConnected } from "@/components/ui";
import { ActionForm, ActionButton } from "@/components/forms";
import { IdeaList } from "@/components/IdeaList";
import { saveBrief, generateChannelIdeas } from "@/app/actions/channels";

export async function ChannelPage({ channel }: { channel: ChannelKey }) {
  const { ws } = await pageCtx();
  const { lang } = await getT();
  const d = CHANNEL_DEFAULTS[channel];
  const brief = await getBrief(ws.id, channel);
  const items = await listIdeas(ws.id, channel);
  const aiReady = isConfigured("llm") && ws.mode !== "demo";
  const name = L(lang, d.name.kk, d.name.ru);

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${d.icon} ${name}`}
        subtitle={brief.account ?? L(lang, "Аккаунт көрсетілмеген", "Аккаунт не указан")}
        right={brief.profileUrl ? <a className="btn-secondary" href={brief.profileUrl} target="_blank" rel="noreferrer">{L(lang, "Профильді ашу ↗", "Открыть профиль ↗")}</a> : undefined}
      />

      <Section title={L(lang, "📡 Деректер көзі", "📡 Источник данных")}>
        <div className="text-sm text-slate-700">
          {channel === "threads" ? (
            <p>
              {L(
                lang,
                "Threads API қосылмаған, сондықтан платформа аккаунттың посттары мен статистикасын өзі оқи алмайды. Төмендегі «Деректер» өрісіне сіз қойған мәтін ғана қолданылады (расталмаған дерек ретінде белгіленеді). API қосу үшін аккаунт иесі Meta-ның ресми Threads рұқсатын беруі керек: threads_basic, threads_manage_insights, THREADS_ACCESS_TOKEN.",
                "Threads API не подключён, поэтому платформа не читает посты и статистику аккаунта сама. Используется только текст, который вы вставите в поле «Данные» (помечается как непроверенные данные). Для API владелец аккаунта должен выдать официальный доступ Meta Threads: threads_basic, threads_manage_insights, THREADS_ACCESS_TOKEN.",
              )}
            </p>
          ) : (
            <p>
              {L(
                lang,
                "Бұл бөлімде тек сіз енгізген промт пен деректер қолданылады. Сыртқы жүйеге қосылмаған.",
                "Здесь используются только ваш промт и данные. Внешние системы не подключены.",
              )}
            </p>
          )}
        </div>
      </Section>

      <Section title={L(lang, "📝 Промт және деректер", "📝 Промт и данные")} right={brief.updatedAt ? <span className="text-xs text-slate-400">{L(lang, "Сақталды", "Сохранено")}: {fmtDateTime(brief.updatedAt, lang)}</span> : <span className="text-xs text-amber-600">{L(lang, "Әлі сақталмаған", "Ещё не сохранено")}</span>}>
        <ActionForm action={saveBrief} submit={L(lang, "Сақтау", "Сохранить")} resetOnSuccess={false}>
          <input type="hidden" name="channel" value={channel} />
          <div className="grid gap-2 md:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              {L(lang, "Аккаунт", "Аккаунт")}
              <input className="input mt-1" name="account" maxLength={200} defaultValue={brief.account ?? ""} placeholder="@..." />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              {L(lang, "Сілтеме", "Ссылка")}
              <input className="input mt-1" name="profileUrl" defaultValue={brief.profileUrl ?? ""} placeholder="https://..." />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-600">
            {L(lang, "Промт (AI осы нұсқаулықпен жұмыс істейді)", "Промт (AI работает по этой инструкции)")}
            <textarea className="input mt-1 h-56 font-mono text-xs" name="prompt" defaultValue={brief.prompt} />
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            {L(lang, "Деректер: посттар, статистика, ескертпелер (көшіріп қойыңыз)", "Данные: посты, статистика, заметки (вставьте текстом)")}
            <textarea className="input mt-1 h-40 text-xs" name="data" defaultValue={brief.data} placeholder={channel === "pr"
              ? L(lang, "Блогерлер мен серіктестер тізімі: аты, сілтемесі, жазылушылар, бағасы, бұрынғы нәтижелер", "Список блогеров и партнёров: имя, ссылка, подписчики, стоимость, прошлые результаты")
              : L(lang, "Мысалы: соңғы посттардың мәтіні және лайк/жауап саны", "Например: тексты последних постов и число лайков/ответов")} />
          </label>
        </ActionForm>
      </Section>

      <Section
        title={L(lang, "✨ AI көмекші", "✨ AI-помощник")}
        right={<Link href="/ideas" className="text-xs font-semibold text-brand-700 underline">{L(lang, "Барлық идеялар →", "Все идеи →")}</Link>}
      >
        {!isConfigured("llm") ? (
          <NotConnected title={L(lang, "AI қосылмаған", "AI не подключён")} missing={["ANTHROPIC_API_KEY"]} note={L(lang, "Кілт қосылғанда осы жерден идеялар мен пост мәтіндерін жасауға болады.", "Когда ключ будет добавлен, здесь можно генерировать идеи и тексты постов.")} />
        ) : (
          <div className="flex flex-wrap gap-2">
            <ActionButton className="btn-primary" disabled={!aiReady} label={L(lang, "💡 10 идея ұсыну", "💡 Предложить 10 идей")} action={generateChannelIdeas.bind(null, channel, "ideas")} />
            <ActionButton disabled={!aiReady} label={L(lang, "✍️ 5 пост мәтінін жазу", "✍️ Написать 5 постов")} action={generateChannelIdeas.bind(null, channel, "drafts")} />
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">
          {L(lang, "AI тек ұсынады. Ештеңе автоматты түрде жарияланбайды.", "AI только предлагает. Ничего не публикуется автоматически.")}
        </p>
      </Section>

      <Section title={L(lang, "Идеялар мен посттар", "Идеи и посты")}>
        <IdeaList items={items} lang={lang} />
      </Section>
    </div>
  );
}
