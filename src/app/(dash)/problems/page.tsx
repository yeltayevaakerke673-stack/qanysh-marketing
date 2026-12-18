import Link from "next/link";
import { pageCtx } from "@/lib/workspace";
import { ensureFresh } from "@/lib/auto-sync";
import { getT } from "@/lib/i18n-server";
import { loadProblems } from "@/lib/problems-data";
import type { Severity } from "@/lib/problems";
import { fmtMoney, fmtDateTime } from "@/lib/format";
import { L } from "@/lib/l";
import { PageHeader, Section } from "@/components/ui";

// First Meta pull on page load can take a while.
export const maxDuration = 60;

const tone: Record<Severity, { box: string; dot: string; kk: string; ru: string }> = {
  critical: { box: "border-red-200 bg-red-50", dot: "bg-red-500", kk: "Шұғыл", ru: "Срочно" },
  warning: { box: "border-amber-200 bg-amber-50", dot: "bg-amber-500", kk: "Назар аударыңыз", ru: "Внимание" },
  opportunity: { box: "border-emerald-200 bg-emerald-50", dot: "bg-emerald-500", kk: "Мүмкіндік", ru: "Возможность" },
  info: { box: "border-slate-200 bg-white", dot: "bg-slate-400", kk: "Ақпарат", ru: "Инфо" },
};

export default async function ProblemsPage() {
  const { ws } = await pageCtx();
  await ensureFresh(ws);
  const { lang } = await getT();
  const problems = await loadProblems(ws, (v) => fmtMoney(v, lang, ws.currency), (d) => fmtDateTime(d, lang) ?? "");
  const tx = (x: { kk: string; ru: string }) => (lang === "ru" ? x.ru : x.kk);
  const counts = (sev: Severity) => problems.filter((p) => p.severity === sev).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title={L(lang, "Проблемалар және шешімдер", "Проблемы и решения")}
        subtitle={L(lang, "Соңғы 7 / 30 күннің нақты деректерінен автоматты түрде табылады", "Находятся автоматически по реальным данным за последние 7 / 30 дней")}
      />

      <div className="flex flex-wrap gap-2 text-xs">
        {(["critical", "warning", "opportunity", "info"] as const).map((sev) => (
          <span key={sev} className="badge bg-slate-100 text-slate-700">
            <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${tone[sev].dot}`} />
            {L(lang, tone[sev].kk, tone[sev].ru)}: {counts(sev)}
          </span>
        ))}
      </div>

      {problems.length === 0 ? (
        <Section>
          <p className="py-6 text-center text-sm text-slate-500">
            ✅ {L(lang, "Қазір деректерде проблема табылған жоқ.", "Сейчас в данных проблем не найдено.")}
          </p>
        </Section>
      ) : (
        <div className="space-y-3">
          {problems.map((p) => (
            <div key={p.id} className={`rounded-xl border p-4 ${tone[p.severity].box}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <span className={`inline-block h-2.5 w-2.5 rounded-full ${tone[p.severity].dot}`} />
                  {tx(p.title)}
                </h3>
                <span className="text-xs font-semibold text-slate-500">{L(lang, tone[p.severity].kk, tone[p.severity].ru)}</span>
              </div>
              <p className="mt-2 text-sm text-slate-700">
                <span className="font-semibold">📊 {L(lang, "Факт", "Факт")}:</span> {tx(p.fact)}
              </p>
              <p className="mt-1 text-sm text-slate-700">
                <span className="font-semibold">💡 {L(lang, "Ұсыныс", "Рекомендация")}:</span> {tx(p.fix)}
              </p>
              {p.href && (
                <Link href={p.href} className="mt-2 inline-block text-xs font-semibold text-brand-700 hover:underline">
                  {L(lang, "Ашу →", "Открыть →")}
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-slate-400">
        {L(
          lang,
          "«Факт» — сіздің Meta, Google Sheet деректеріңізден алынған сандар. «Ұсыныс» — болжам/кеңес, өзі ештеңе өзгертпейді: жарнаманы тоқтату мен бюджетті өзгерту тек сіздің растауыңызбен.",
          "«Факт» — цифры из ваших данных Meta и Google Sheet. «Рекомендация» — совет, сама ничего не меняет: остановка рекламы и изменение бюджета только с вашего подтверждения.",
        )}
      </p>
    </div>
  );
}
