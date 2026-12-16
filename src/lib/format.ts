import type { Lang } from "./i18n";

const loc = (lang: Lang) => (lang === "ru" ? "ru-RU" : "kk-KZ");

export const fmtMoney = (v: number | null | undefined, lang: Lang, currency = "KZT") =>
  v == null || !Number.isFinite(v)
    ? "—"
    : new Intl.NumberFormat(loc(lang), { style: "currency", currency, maximumFractionDigits: 0 }).format(v);

export const fmtNum = (v: number | null | undefined, lang: Lang, digits = 0) =>
  v == null || !Number.isFinite(v)
    ? "—"
    : new Intl.NumberFormat(loc(lang), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);

export const fmtPct = (v: number | null | undefined, lang: Lang) => (v == null ? "—" : `${fmtNum(v, lang, 2)}%`);

export const fmtX = (v: number | null | undefined, lang: Lang) => (v == null ? "—" : `${fmtNum(v, lang, 2)}×`);

export const fmtDateTime = (d: Date | string | null | undefined, lang: Lang) =>
  d == null
    ? null
    : new Intl.DateTimeFormat(loc(lang), {
        timeZone: "Asia/Almaty",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(typeof d === "string" ? new Date(d) : d);
