/**
 * «Проблемалар» — rule-based problem finder.
 * Every problem is computed only from numbers we actually have (Meta, Google Sheet, sync log).
 * "fact" is what the data shows; "fix" is a recommendation (not a fact) and never runs anything by itself:
 * pausing ads or changing budgets still needs the owner's typed confirmation on the Target page.
 */
import type { AdVerdict } from "./metrics";

export type Severity = "critical" | "warning" | "info" | "opportunity";
export type Txt = { kk: string; ru: string };
export type Problem = { id: string; severity: Severity; title: Txt; fact: Txt; fix: Txt; href?: string };

export type PeriodAds = { spend: number; impressions: number; clicks: number; leads: number };
export type AdRow = {
  name: string;
  active: boolean;
  verdict: AdVerdict | null;
  cur: PeriodAds;
  prev: PeriodAds;
};

export type ProblemInput = {
  today: string;
  /** Last 7 days and the 7 days before, Meta totals. null = no Meta data at all. */
  ads: { cur: PeriodAds; prev: PeriodAds } | null;
  /** Spend per day for the last 3 days (Meta), oldest first. */
  lastDaysSpend: number[];
  activeCampaigns: number;
  adRows: AdRow[];
  /** Sheet totals for last 30 / previous 30 days. null = no sheet data. */
  sheet: { cur: { leads: number; sales: number }; prev: { leads: number; sales: number }; lastFilledDate: string | null; leads7: number } | null;
  syncErrors: { kind: string; message: string; at: string }[];
  notConnected: string[];
  money: (v: number | null) => string;
};

const pct = (a: number, b: number) => (b === 0 ? null : ((a - b) / b) * 100);
const r0 = (n: number) => Math.round(n);
const cplOf = (p: PeriodAds) => (p.leads > 0 ? p.spend / p.leads : null);
const ctrOf = (p: PeriodAds) => (p.impressions > 0 ? (p.clicks / p.impressions) * 100 : null);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
const list = (names: string[], max = 3) => names.slice(0, max).map((n) => `«${n}»`).join(", ") + (names.length > max ? ` +${names.length - max}` : "");

const NAMES: Record<string, Txt> = {
  meta_ads: { kk: "Meta жарнамасы", ru: "Реклама Meta" },
  sheet_daily: { kk: "Google Sheet", ru: "Google Sheet" },
  instagram: { kk: "Instagram", ru: "Instagram" },
};
const nm = (k: string) => NAMES[k] ?? { kk: k, ru: k };

export function findProblems(i: ProblemInput): Problem[] {
  const out: Problem[] = [];
  const m = i.money;

  for (const e of i.syncErrors) {
    out.push({
      id: `sync_${e.kind}`,
      severity: "critical",
      title: { kk: `${nm(e.kind).kk} деректері жаңармай тұр`, ru: `Данные «${nm(e.kind).ru}» не обновляются` },
      fact: { kk: `Соңғы синхрондау қатемен аяқталды (${e.at}): ${e.message}`, ru: `Последняя синхронизация завершилась ошибкой (${e.at}): ${e.message}` },
      fix: {
        kk: e.kind === "meta_ads" ? "Meta маркерінің мерзімі мен рұқсаттарын тексеріңіз (ads_read). Түзелмесе, жаңа маркер жасап Vercel-ге қойыңыз." : "Кестенің «Сілтеме арқылы қарау» рұқсаты ашық екенін және бет атаулары өзгермегенін тексеріңіз.",
        ru: e.kind === "meta_ads" ? "Проверьте срок и права токена Meta (ads_read). Если не помогает — создайте новый токен и добавьте в Vercel." : "Проверьте, что таблица открыта по ссылке и названия листов не менялись.",
      },
      href: "/settings",
    });
  }

  if (i.ads && i.activeCampaigns > 0 && i.lastDaysSpend.length >= 2 && i.lastDaysSpend.every((s) => s === 0)) {
    out.push({
      id: "no_spend",
      severity: "critical",
      title: { kk: "Белсенді кампания бар, бірақ ақша жұмсалмай тұр", ru: "Есть активные кампании, но нет расхода" },
      fact: { kk: `${i.activeCampaigns} белсенді кампания, соңғы ${i.lastDaysSpend.length} күнде шығын 0.`, ru: `${i.activeCampaigns} активных кампаний, расход за последние ${i.lastDaysSpend.length} дня — 0.` },
      fix: { kk: "Ads Manager → Төлем баптауларын тексеріңіз (карта қабылданбауы мүмкін), жарнамалар модерациядан өтті ме, қараңыз.", ru: "Проверьте оплату в Ads Manager (карта могла быть отклонена) и прошли ли объявления модерацию." },
      href: "/target",
    });
  }

  if (i.ads) {
    const { cur, prev } = i.ads;
    const c1 = cplOf(cur), c0 = cplOf(prev);
    if (c1 != null && c0 != null && prev.leads >= 5) {
      const d = pct(c1, c0)!;
      if (d >= 30) {
        out.push({
          id: "cpl_up",
          severity: "warning",
          title: { kk: "Лид бағасы (CPL) өсті", ru: "Выросла цена лида (CPL)" },
          fact: { kk: `Соңғы 7 күн: ${m(c1)}, алдыңғы 7 күн: ${m(c0)} (+${r0(d)}%).`, ru: `Последние 7 дней: ${m(c1)}, предыдущие 7 дней: ${m(c0)} (+${r0(d)}%).` },
          fix: { kk: "Төмендегі «нашар жарнамаларды» тоқтатуды ұсынамыз, ең арзан лид әкелетін креативтерге ұқсас 2-3 жаңа креатив қосыңыз.", ru: "Рекомендуем остановить «плохие объявления» ниже и добавить 2–3 новых креатива по образцу самых дешёвых." },
          href: "/target?level=ad&range=week",
        });
      }
    }
    if (prev.leads >= 5) {
      const d = pct(cur.leads, prev.leads)!;
      if (d <= -30) {
        out.push({
          id: "leads_down",
          severity: "warning",
          title: { kk: "Meta-дан лид азайды", ru: "Меньше лидов из Meta" },
          fact: { kk: `Соңғы 7 күн: ${cur.leads} лид, алдыңғы 7 күн: ${prev.leads} (${r0(d)}%). Шығын: ${m(cur.spend)} / ${m(prev.spend)}.`, ru: `Последние 7 дней: ${cur.leads} лидов, предыдущие 7 дней: ${prev.leads} (${r0(d)}%). Расход: ${m(cur.spend)} / ${m(prev.spend)}.` },
          fix: { kk: "Шығын да азайса, бюджетті не төлемді тексеріңіз. Шығын сол қалпы болса, креативтер ескірген болуы мүмкін: жаңасын іске қосыңыз.", ru: "Если упал и расход — проверьте бюджет и оплату. Если расход тот же — креативы, вероятно, выгорели: запустите новые." },
          href: "/target?range=week",
        });
      }
    }
  }

  const toPause = i.adRows.filter((a) => a.active && a.verdict === "pause");
  if (toPause.length) {
    const wasted = toPause.reduce((s, a) => s + a.cur.spend, 0);
    out.push({
      id: "ads_pause",
      severity: "warning",
      title: { kk: `${toPause.length} жарнама ақшаны тиімсіз жұмсап жатыр`, ru: `${toPause.length} объявл. тратят бюджет неэффективно` },
      fact: { kk: `${list(toPause.map((a) => a.name))}: 7 күнде ${m(wasted)} жұмсалды, CPL орташадан ≥160% немесе лид жоқ.`, ru: `${list(toPause.map((a) => a.name))}: за 7 дней потрачено ${m(wasted)}, CPL ≥160% от среднего или нет лидов.` },
      fix: { kk: "Target бетінде бұл жарнамаларды тоқтатуды ұсыныңыз, тоқтату тек сіз CONFIRM деп растағаннан кейін орындалады.", ru: "Предложите остановку на странице Таргет; она выполнится только после вашего подтверждения CONFIRM." },
      href: "/target?level=ad&range=week",
    });
  }

  const fatigued = i.adRows.filter((a) => {
    if (!a.active || a.cur.impressions < 1000 || a.prev.impressions < 1000) return false;
    const c1 = ctrOf(a.cur), c0 = ctrOf(a.prev);
    return c1 != null && c0 != null && c0 > 0 && (c1 - c0) / c0 <= -0.3;
  });
  if (fatigued.length) {
    out.push({
      id: "fatigue",
      severity: "warning",
      title: { kk: "Креативтер ескіре бастады", ru: "Креативы выгорают" },
      fact: {
        kk: `${list(fatigued.map((a) => a.name))}: CTR алдыңғы аптамен салыстырғанда 30%-дан көп түсті.`,
        ru: `${list(fatigued.map((a) => a.name))}: CTR упал более чем на 30% к прошлой неделе.`,
      },
      fix: { kk: "Creative Studio-да осы жарнамалардың жаңа нұсқасын жасаңыз (жаңа сурет/тақырып, оффер сол күйі).", ru: "Сделайте в Creative Studio новые версии этих объявлений (новая картинка/заголовок, тот же оффер)." },
      href: "/creative",
    });
  }

  const activeCount = i.adRows.filter((a) => a.active).length;
  if (i.ads && activeCount > 0 && activeCount < 3) {
    out.push({
      id: "few_creatives",
      severity: "info",
      title: { kk: "Белсенді креатив аз", ru: "Мало активных креативов" },
      fact: { kk: `Қазір тек ${activeCount} жарнама жүріп тұр.`, ru: `Сейчас работает только ${activeCount} объявл.` },
      fix: { kk: "Тест үшін кемінде 3-5 түрлі креатив ұстаған дұрыс (бұл тәжірибелік ұсыныс, сіздің деректен шыққан факт емес).", ru: "Для теста лучше держать 3–5 разных креативов (это практическая рекомендация, а не факт из ваших данных)." },
      href: "/creative",
    });
  }

  const toScale = i.adRows.filter((a) => a.active && a.verdict === "scale");
  if (toScale.length) {
    out.push({
      id: "ads_scale",
      severity: "opportunity",
      title: { kk: `${toScale.length} жарнама өте жақсы жұмыс істеп тұр`, ru: `${toScale.length} объявл. работают отлично` },
      fact: { kk: `${list(toScale.map((a) => a.name))}: CPL орташадан ≤70%, кемінде 3 лид.`, ru: `${list(toScale.map((a) => a.name))}: CPL ≤70% от среднего, минимум 3 лида.` },
      fix: { kk: "Бюджетті 20-30%-ға көтеруді ұсынамыз. Өзгеріс тек сіз растағаннан кейін орындалады.", ru: "Рекомендуем поднять бюджет на 20–30%. Изменение выполнится только после вашего подтверждения." },
      href: "/target?level=ad&range=week",
    });
  }

  if (i.sheet) {
    const s = i.sheet;
    if (s.lastFilledDate && daysBetween(s.lastFilledDate, i.today) >= 2) {
      out.push({
        id: "sheet_stale",
        severity: "warning",
        title: { kk: "Google Sheet толтырылмай қалған", ru: "Google Sheet не заполняется" },
        fact: { kk: `Соңғы толтырылған күн: ${s.lastFilledDate} (${daysBetween(s.lastFilledDate, i.today)} күн бұрын).`, ru: `Последний заполненный день: ${s.lastFilledDate} (${daysBetween(s.lastFilledDate, i.today)} дн. назад).` },
        fix: { kk: "Сатылым менеджеріне кестені күн сайын толтыруды еске салыңыз, әйтпесе сатылым мен конверсия дұрыс есептелмейді.", ru: "Напомните менеджеру заполнять таблицу ежедневно, иначе продажи и конверсия считаются неверно." },
        href: "/sales",
      });
    }
    if (s.prev.leads >= 10 && s.cur.leads > 0 && s.prev.sales > 0) {
      const c1 = (s.cur.sales / s.cur.leads) * 100, c0 = (s.prev.sales / s.prev.leads) * 100;
      if (c0 > 0 && (c1 - c0) / c0 <= -0.3) {
        out.push({
          id: "conversion_down",
          severity: "warning",
          title: { kk: "Лидтен сатылымға конверсия түсті", ru: "Упала конверсия из лида в продажу" },
          fact: { kk: `Соңғы 30 күн: ${c1.toFixed(1)}% (${s.cur.sales}/${s.cur.leads}), алдыңғы 30 күн: ${c0.toFixed(1)}% (${s.prev.sales}/${s.prev.leads}).`, ru: `Последние 30 дней: ${c1.toFixed(1)}% (${s.cur.sales}/${s.cur.leads}), предыдущие 30 дней: ${c0.toFixed(1)}% (${s.prev.sales}/${s.prev.leads}).` },
          fix: { kk: "Лидтерге жауап беру жылдамдығын және менеджер скриптін тексеріңіз. Лид сапасы төмендесе, жарнама аудиториясын қараңыз.", ru: "Проверьте скорость ответа на лиды и скрипт менеджера. Если упало качество лидов — пересмотрите аудиторию рекламы." },
          href: "/sales",
        });
      }
    }
    if (i.ads && i.ads.cur.leads >= 10 && s.leads7 >= 0) {
      const gap = pct(s.leads7, i.ads.cur.leads)!;
      if (gap <= -40) {
        out.push({
          id: "lead_gap",
          severity: "warning",
          title: { kk: "Meta лидтері кестеге толық жетпей тұр", ru: "Лиды из Meta не доходят до таблицы" },
          fact: { kk: `Соңғы 7 күн: Meta ${i.ads.cur.leads} лид көрсетеді, кестеде ${s.leads7} лид (${r0(gap)}%).`, ru: `Последние 7 дней: Meta показывает ${i.ads.cur.leads} лидов, в таблице ${s.leads7} (${r0(gap)}%).` },
          fix: { kk: "Лид-форма → менеджер → кесте тізбегін тексеріңіз: лидтер жоғалып жатқан болуы мүмкін, не кесте кеш толтырылады.", ru: "Проверьте цепочку лид-форма → менеджер → таблица: лиды могут теряться или таблица заполняется с опозданием." },
          href: "/sales",
        });
      }
    }
  }

  for (const k of i.notConnected) {
    out.push({
      id: `nc_${k}`,
      severity: "info",
      title: { kk: `${nm(k).kk} қосылмаған`, ru: `${nm(k).ru} не подключён` },
      fact: { kk: "Бұл дереккөз бойынша талдау жасалмайды.", ru: "По этому источнику анализ не выполняется." },
      fix: { kk: "Баптаулар бетінде қандай кілт керек екені жазылған.", ru: "На странице Настройки указано, какой ключ нужен." },
      href: "/settings",
    });
  }

  const order: Record<Severity, number> = { critical: 0, warning: 1, opportunity: 2, info: 3 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}
