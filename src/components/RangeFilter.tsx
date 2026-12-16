"use client";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";

type Labels = { day: string; week: string; month: string; custom: string; from: string; to: string; apply: string };

export function RangeFilter({ labels, current, from, to }: { labels: Labels; current: string; from: string; to: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [f, setF] = useState(from);
  const [tt, setT] = useState(to);
  const go = (params: Record<string, string>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(params)) next.set(k, v);
    if (params.range !== "custom") {
      next.delete("from");
      next.delete("to");
    }
    router.push(`${path}?${next.toString()}`);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
        {(["day", "week", "month"] as const).map((k) => (
          <button
            key={k}
            onClick={() => go({ range: k })}
            className={clsx("rounded-md px-2.5 py-1 text-xs font-medium", current === k ? "bg-brand-600 text-white" : "text-slate-600")}
          >
            {labels[k]}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1 text-xs">
        <input type="date" className="input w-36 py-1 text-xs" value={f} onChange={(e) => setF(e.target.value)} aria-label={labels.from} />
        <span>—</span>
        <input type="date" className="input w-36 py-1 text-xs" value={tt} onChange={(e) => setT(e.target.value)} aria-label={labels.to} />
        <button className={clsx("btn-secondary py-1 text-xs", current === "custom" && "border-brand-500")} onClick={() => go({ range: "custom", from: f, to: tt })}>
          {labels.apply}
        </button>
      </div>
    </div>
  );
}
