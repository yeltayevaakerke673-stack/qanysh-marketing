import clsx from "clsx";
import Link from "next/link";

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="h1">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "good" | "bad" | "muted" }) {
  return (
    <div className="card">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={clsx("mt-1 text-2xl font-bold", value === "—" ? "text-slate-300" : "text-slate-900")}>{value}</div>
      {hint && (
        <div className={clsx("mt-1 text-xs", tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-rose-600" : "text-slate-400")}>{hint}</div>
      )}
    </div>
  );
}

export function Section({ title, right, children, className }: { title?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={clsx("card", className)}>
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="h2">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function NotConnected({ title, missing, note }: { title: string; missing: string[]; note?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <div className="font-semibold">{title}</div>
      {missing.length > 0 && (
        <div className="mt-1">
          <code className="text-xs">{missing.join(", ")}</code>
        </div>
      )}
      {note && <p className="mt-1 text-xs">{note}</p>}
      <Link href="/settings" className="mt-2 inline-block text-xs font-semibold underline">
        Settings →
      </Link>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <div className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-400">{text}</div>;
}

export function Badge({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "green" | "red" | "amber" | "blue" }) {
  const c = {
    slate: "bg-slate-100 text-slate-700",
    green: "bg-emerald-100 text-emerald-800",
    red: "bg-rose-100 text-rose-800",
    amber: "bg-amber-100 text-amber-800",
    blue: "bg-brand-100 text-brand-700",
  }[tone];
  return <span className={clsx("badge", c)}>{children}</span>;
}
