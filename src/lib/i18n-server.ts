import "server-only";
import { cookies } from "next/headers";
import { dictionaries, type Lang } from "./i18n";

export async function getLang(): Promise<Lang> {
  const jar = await cookies();
  return jar.get("lang")?.value === "ru" ? "ru" : "kk";
}

export async function getT() {
  const lang = await getLang();
  return { lang, t: dictionaries[lang] };
}
