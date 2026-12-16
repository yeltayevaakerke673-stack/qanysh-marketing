"use server";
import { cookies } from "next/headers";

export async function setLang(lang: "kk" | "ru") {
  const jar = await cookies();
  jar.set("lang", lang === "ru" ? "ru" : "kk", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
