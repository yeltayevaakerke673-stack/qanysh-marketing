import type { Lang } from "./i18n";
/** Inline bilingual string for one-off labels. */
export const L = (lang: Lang, kk: string, ru: string) => (lang === "ru" ? ru : kk);
