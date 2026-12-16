"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { generateReport } from "@/app/actions/sales";

export function GenerateReportButtons({ ranges, labels }: { ranges: { period: "day" | "week" | "month" | "custom"; from: string; to: string; label: string }[]; labels: { generate: string } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {ranges.map((r) => (
        <button key={r.period} className="btn-primary" disabled={pending}
          onClick={() => start(async () => { const x = await generateReport(r.period, r.from, r.to); if (x.ok) router.push(`/reports?id=${x.data!.id}`); else setMsg(x.error); })}>
          {pending ? "…" : `${labels.generate}: ${r.label}`}
        </button>
      ))}
      {msg && <span className="text-xs text-rose-600">{msg}</span>}
    </div>
  );
}
