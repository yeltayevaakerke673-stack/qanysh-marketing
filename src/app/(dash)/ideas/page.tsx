import Link from "next/link";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { L } from "@/lib/l";
import { listIdeas } from "@/lib/channels/data";
import type { IdeaChannel } from "@/db/schema";
import { PageHeader, Section } from "@/components/ui";
import { ActionForm } from "@/components/forms";
import { IdeaList, CHANNEL_LABEL } from "@/components/IdeaList";
import { addIdea } from "@/app/actions/channels";

const FILTERS: (IdeaChannel | "all")[] = ["all", "threads", "pr", "instagram", "ads", "general"];

export default async function IdeasPage({ searchParams }: { searchParams: Promise<{ ch?: string; st?: string }> }) {
  const { ws } = await pageCtx();
  const { lang } = await getT();
  const sp = await searchParams;
  const ch = FILTERS.includes(sp.ch as IdeaChannel) && sp.ch !== "all" ? (sp.ch as IdeaChannel) : undefined;
  const all = await listIdeas(ws.id, ch);
  const showRejected = sp.st === "all";
  const items = showRejected ? all : all.filter((i) => i.status !== "rejected");
  const count = (s: string) => all.filter((i) => i.status === s).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title={L(lang, "💡 Идеялар", "💡 Идеи")}
        subtitle={L(lang, "Барлық арналардың идеялары бір жерде: Тредс, PR, Instagram, таргет", "Идеи всех каналов в одном месте: Threads, PR, Instagram, таргет")}
      />

      <div className="flex flex-wrap gap-1.5 text-xs">
        {FILTERS.map((f) => {
          const active = (f === "all" && !ch) || f === ch;
          const label = f === "all" ? L(lang, "Барлығы", "Все") : L(lang, CHANNEL_LABEL[f].kk, CHANNEL_LABEL[f].ru);
          return (
            <Link key={f} href={f === "all" ? "/ideas" : `/ideas?ch=${f}`} className={`badge ${active ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700"}`}>
              {label}
            </Link>
          );
        })}
        <span className="ml-auto text-slate-500">
          {L(lang, "Жаңа", "Новые")}: {count("new")} · {L(lang, "Мақұлданған", "Одобрено")}: {count("approved")} · {L(lang, "Қолданылған", "Использовано")}: {count("used")}
        </span>
      </div>

      <Section title={L(lang, "➕ Идея қосу", "➕ Добавить идею")}>
        <ActionForm action={addIdea} submit={L(lang, "Қосу", "Добавить")}>
          <div className="grid gap-2 md:grid-cols-[1fr_180px]">
            <input className="input" name="title" required placeholder={L(lang, "Идея", "Идея")} />
            <select className="input" name="channel" defaultValue={ch ?? "general"}>
              {FILTERS.filter((f) => f !== "all").map((f) => (
                <option key={f} value={f}>{L(lang, CHANNEL_LABEL[f].kk, CHANNEL_LABEL[f].ru)}</option>
              ))}
            </select>
          </div>
          <textarea className="input h-20" name="body" placeholder={L(lang, "Толығырақ (міндетті емес)", "Подробнее (необязательно)")} />
        </ActionForm>
      </Section>

      <Section
        title={L(lang, "Тізім", "Список")}
        right={
          <Link href={`/ideas?${new URLSearchParams({ ...(ch ? { ch } : {}), ...(showRejected ? {} : { st: "all" }) })}`} className="text-xs underline text-slate-500">
            {showRejected ? L(lang, "Қабылданбағандарды жасыру", "Скрыть отклонённые") : L(lang, "Қабылданбағандарды көрсету", "Показать отклонённые")}
          </Link>
        }
      >
        <IdeaList items={items} lang={lang} showChannel />
      </Section>
    </div>
  );
}
