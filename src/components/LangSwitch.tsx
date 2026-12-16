"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import clsx from "clsx";
import { setLang } from "@/app/actions/prefs";

export function LangSwitch({ lang }: { lang: "kk" | "ru" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold">
      {(["kk", "ru"] as const).map((l) => (
        <button
          key={l}
          disabled={pending}
          onClick={() => start(async () => { await setLang(l); router.refresh(); })}
          className={clsx("rounded-md px-2 py-1 uppercase", lang === l ? "bg-slate-900 text-white" : "text-slate-600")}
        >
          {l === "kk" ? "ҚАЗ" : "РУС"}
        </button>
      ))}
    </div>
  );
}
