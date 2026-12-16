"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import type { z } from "zod";
import type { TargetAnalysisSchema } from "@/lib/ai/prompts";
import { proposeAction, decideAction, runTargetAnalystAction, syncMetaAction } from "@/app/actions/target";

export function SyncMetaButton({ label, disabled, title }: { label: string; disabled: boolean; title?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button className="btn-secondary" disabled={disabled || pending} title={title}
        onClick={() => start(async () => { const r = await syncMetaAction(); setMsg(r.ok ? `✓ ${r.data?.rows ?? 0}` : r.error); router.refresh(); })}>
        ⟳ {pending ? "…" : label}
      </button>
      {msg && <span className="max-w-xs truncate text-xs text-slate-600" title={msg}>{msg}</span>}
    </span>
  );
}

export function ProposeMenu({ level, metaId, name, active, currentBudget, labels }: {
  level: "campaign" | "adset" | "ad"; metaId: string; name: string; active: boolean; currentBudget: number | null;
  labels: { pause: string; activate: string; budget: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [budget, setBudget] = useState<string>(currentBudget ? String(currentBudget) : "");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const go = (action: "pause" | "activate" | "set_daily_budget") =>
    start(async () => {
      const r = await proposeAction({ level, metaId, name, action, newDailyBudget: action === "set_daily_budget" ? Number(budget) : null, source: "user" });
      setMsg(r.ok ? "→ pending" : r.error);
      setOpen(false);
      router.refresh();
    });
  return (
    <div className="relative inline-block">
      <button className="btn-secondary px-2 py-0.5 text-xs" onClick={() => setOpen((o) => !o)} disabled={pending}>⋯</button>
      {msg && <span className="ml-1 text-[10px] text-slate-500">{msg}</span>}
      {open && (
        <div className="absolute right-0 z-10 mt-1 w-56 space-y-1 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          {active ? (
            <button className="w-full rounded px-2 py-1 text-left text-xs hover:bg-slate-50" onClick={() => go("pause")}>⏸ {labels.pause}</button>
          ) : (
            <button className="w-full rounded px-2 py-1 text-left text-xs hover:bg-slate-50" onClick={() => go("activate")}>▶ {labels.activate}</button>
          )}
          {level !== "ad" && (
            <div className="flex gap-1">
              <input className="input py-0.5 text-xs" type="number" min={1} value={budget} onChange={(e) => setBudget(e.target.value)} />
              <button className="btn-secondary px-2 py-0.5 text-xs" disabled={!Number(budget)} onClick={() => go("set_daily_budget")}>{labels.budget}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function DecideAction({ id, expected, labels }: { id: number; expected: string; labels: { confirm: string; reject: string; type: string } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const run = (d: "approve" | "reject") =>
    start(async () => {
      const r = await decideAction(id, d, typed);
      setMsg(r.ok ? "✓" : r.error);
      router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input className="input w-28 py-1 text-xs" placeholder={expected} value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={`${labels.type}: ${expected}`} />
      <button className="btn-danger py-1 text-xs" disabled={pending || typed.trim().toUpperCase() !== expected} onClick={() => run("approve")}>{labels.confirm}</button>
      <button className="btn-secondary py-1 text-xs" disabled={pending} onClick={() => run("reject")}>{labels.reject}</button>
      {msg && <span className={clsx("text-xs", msg === "✓" ? "text-emerald-600" : "text-rose-600")}>{msg}</span>}
    </div>
  );
}

type Analysis = z.infer<typeof TargetAnalysisSchema>;

export function TargetAnalyst({ from, to, ready, labels, questions }: {
  from: string; to: string; ready: boolean;
  labels: { run: string; keyNeeded: string; fact: string; assumption: string; proposalsNote: string };
  questions: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [res, setRes] = useState<Analysis | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button className="btn-primary" disabled={!ready || pending}
          onClick={() => start(async () => { setErr(null); const r = await runTargetAnalystAction(from, to); if (r.ok) { setRes(r.data!); router.refresh(); } else setErr(r.error); })}>
          ✨ {pending ? "…" : labels.run}
        </button>
        {!ready && <span className="text-xs text-amber-700">{labels.keyNeeded}: ANTHROPIC_API_KEY</span>}
        {err && <span className="text-xs text-rose-600">{err}</span>}
      </div>
      {res && (
        <div className="space-y-3 text-sm">
          <p className="rounded-lg bg-brand-50 p-3 text-slate-800">{res.summary}</p>
          <div className="grid gap-2 md:grid-cols-2">
            {res.answers.map((a) => (
              <div key={a.question} className="rounded-lg border border-slate-200 p-3">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500">{questions[a.question] ?? a.question}</span>
                  <span className={clsx("badge", a.kind === "fact" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800")}>
                    {a.kind === "fact" ? labels.fact : labels.assumption}
                  </span>
                </div>
                <p className="text-slate-800">{a.answer}</p>
              </div>
            ))}
          </div>
          {res.proposals.length > 0 && <p className="text-xs text-slate-500">{labels.proposalsNote}</p>}
        </div>
      )}
    </div>
  );
}
