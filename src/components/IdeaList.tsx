import { ActionButton } from "@/components/forms";
import { Badge, Empty } from "@/components/ui";
import { setIdeaStatus, deleteIdea } from "@/app/actions/channels";
import { L } from "@/lib/l";
import type { Lang } from "@/lib/i18n";
import type { schema } from "@/db";

type Idea = typeof schema.ideas.$inferSelect;

const STATUS_LABEL = {
  new: { kk: "Жаңа", ru: "Новая", tone: "blue" },
  approved: { kk: "Мақұлданды", ru: "Одобрено", tone: "green" },
  used: { kk: "Қолданылды", ru: "Использовано", tone: "slate" },
  rejected: { kk: "Қабылданбады", ru: "Отклонено", tone: "red" },
} as const;

export const CHANNEL_LABEL: Record<string, { kk: string; ru: string }> = {
  threads: { kk: "Тредс", ru: "Threads" },
  pr: { kk: "PR", ru: "PR" },
  instagram: { kk: "Instagram", ru: "Instagram" },
  ads: { kk: "Таргет", ru: "Таргет" },
  general: { kk: "Жалпы", ru: "Общее" },
};

export function IdeaList({ items, lang, showChannel }: { items: Idea[]; lang: Lang; showChannel?: boolean }) {
  if (!items.length) return <Empty text={L(lang, "Әзірге идея жоқ", "Пока идей нет")} />;
  return (
    <div className="space-y-2">
      {items.map((it) => {
        const st = STATUS_LABEL[it.status];
        return (
          <div key={it.id} className={`rounded-xl border p-3 ${it.status === "rejected" ? "border-slate-100 bg-slate-50 opacity-60" : "border-slate-200 bg-white"}`}>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Badge tone={st.tone}>{L(lang, st.kk, st.ru)}</Badge>
              {showChannel && <Badge>{L(lang, CHANNEL_LABEL[it.channel]?.kk ?? it.channel, CHANNEL_LABEL[it.channel]?.ru ?? it.channel)}</Badge>}
              <Badge>{it.kind === "draft" ? L(lang, "Пост мәтіні", "Текст поста") : L(lang, "Идея", "Идея")}</Badge>
              {it.source === "ai" ? (
                <Badge tone="amber">
                  AI · {it.basis === "owner_data" ? L(lang, "сіздің деректеріңізге сүйенді", "по вашим данным") : L(lang, "болжам", "предположение")}
                </Badge>
              ) : (
                <Badge>{L(lang, "Қолмен қосылған", "Добавлено вручную")}</Badge>
              )}
            </div>
            <div className="mt-1.5 font-semibold text-slate-900">{it.title}</div>
            {it.body && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{it.body}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {it.status !== "approved" && <ActionButton className="btn-secondary py-0.5 text-xs" label={L(lang, "✓ Мақұлдау", "✓ Одобрить")} action={setIdeaStatus.bind(null, it.id, "approved")} />}
              {it.status !== "used" && <ActionButton className="btn-secondary py-0.5 text-xs" label={L(lang, "Қолданылды", "Использовано")} action={setIdeaStatus.bind(null, it.id, "used")} />}
              {it.status !== "rejected" && <ActionButton className="btn-secondary py-0.5 text-xs" label={L(lang, "✕ Керек емес", "✕ Не нужно")} action={setIdeaStatus.bind(null, it.id, "rejected")} />}
              <ActionButton className="btn-secondary py-0.5 text-xs" label={L(lang, "Өшіру", "Удалить")} confirmText={L(lang, "Өшіру керек пе?", "Удалить?")} action={deleteIdea.bind(null, it.id)} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
