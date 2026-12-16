"use client";
/**
 * Chart components (Recharts). Palette = validated default categorical order (dataviz reference),
 * assigned in fixed order by series, never by rank. One y-axis per chart (no dual axes).
 */
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, Cell, LabelList,
} from "recharts";

export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const INK2 = "#666666";
const GRID = "#e7e7e7";
const AXIS = "#c2c2c2";

const fmt = (locale: string) => (v: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1, notation: v >= 100000 ? "compact" : "standard" }).format(v);

type SeriesDef = { key: string; label: string };

export function TimeLine({ data, series, locale = "kk-KZ", height = 240 }: { data: Record<string, unknown>[]; series: SeriesDef[]; locale?: string; height?: number }) {
  const f = fmt(locale);
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="date" tick={{ fill: INK2, fontSize: 11 }} tickLine={false} axisLine={{ stroke: AXIS }} tickFormatter={(d: string) => d.slice(5)} minTickGap={24} />
          <YAxis tick={{ fill: INK2, fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={f} width={56} />
          <Tooltip formatter={(v) => f(Number(v))} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12, color: INK2 }} iconType="plainline" />}
          {series.map((s, i) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={SERIES[i]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} connectNulls={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HBar({ data, valueKey, label, locale = "kk-KZ", height, colorIndex = 0 }: { data: { name: string; [k: string]: unknown }[]; valueKey: string; label: string; locale?: string; height?: number; colorIndex?: number }) {
  const f = fmt(locale);
  const h = height ?? Math.max(120, data.length * 34 + 24);
  return (
    <div style={{ height: h }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 56, left: 8, bottom: 4 }} barCategoryGap={6}>
          <CartesianGrid stroke={GRID} horizontal={false} />
          <XAxis type="number" tick={{ fill: INK2, fontSize: 11 }} tickLine={false} axisLine={{ stroke: AXIS }} tickFormatter={f} />
          <YAxis type="category" dataKey="name" tick={{ fill: "#191919", fontSize: 11 }} tickLine={false} axisLine={false} width={150} />
          <Tooltip formatter={(v) => [f(Number(v)), label]} contentStyle={{ borderRadius: 8, fontSize: 12 }} cursor={{ fill: "#f1f5f9" }} />
          <Bar dataKey={valueKey} name={label} fill={SERIES[colorIndex]} radius={[0, 4, 4, 0]} maxBarSize={22}>
            <LabelList dataKey={valueKey} position="right" formatter={(v: unknown) => f(Number(v))} style={{ fill: "#191919", fontSize: 11 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GroupedBars({ data, series, locale = "kk-KZ", height = 260 }: { data: Record<string, unknown>[]; series: SeriesDef[]; locale?: string; height?: number }) {
  const f = fmt(locale);
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="name" tick={{ fill: INK2, fontSize: 11 }} tickLine={false} axisLine={{ stroke: AXIS }} />
          <YAxis tick={{ fill: INK2, fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={f} width={48} />
          <Tooltip formatter={(v) => f(Number(v))} contentStyle={{ borderRadius: 8, fontSize: 12 }} cursor={{ fill: "#f1f5f9" }} />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12, color: INK2 }} />}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={SERIES[i]} radius={[4, 4, 0, 0]} maxBarSize={28} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Funnel as horizontal bars: each stage shows count and step conversion from previous stage. */
export function Funnel({ stages, locale = "kk-KZ" }: { stages: { label: string; value: number | null; display?: string }[]; locale?: string }) {
  const f = fmt(locale);
  const max = Math.max(1, ...stages.map((s) => s.value ?? 0));
  return (
    <div className="space-y-2">
      {stages.map((s, i) => {
        const prev = i > 0 ? stages[i - 1].value : null;
        const conv = s.value != null && prev ? (s.value / prev) * 100 : null;
        const w = s.value == null ? 0 : Math.max(2, (s.value / max) * 100);
        return (
          <div key={s.label} className="grid grid-cols-[150px_1fr_90px] items-center gap-3 text-sm">
            <div className="text-slate-600">{s.label}</div>
            <div className="h-7 rounded bg-slate-100">
              <div className="flex h-7 items-center rounded px-2 text-xs font-semibold text-white" style={{ width: `${w}%`, background: SERIES[0] }}>
                {s.value == null ? "" : (s.display ?? f(s.value))}
              </div>
            </div>
            <div className="text-right text-xs text-slate-500">
              {s.value == null ? "—" : i === 0 || conv == null ? "" : `${conv.toFixed(1)}%`}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Donutless({ data }: { data: { name: string; value: number }[] }) {
  // Simple ranked bars for shares (pie charts avoided on purpose).
  const total = data.reduce((a, b) => a + b.value, 0) || 1;
  return (
    <div className="space-y-1.5">
      {data.map((d, i) => (
        <div key={d.name} className="flex items-center gap-2 text-xs">
          <span className="w-28 truncate text-slate-600">{d.name}</span>
          <div className="h-3 flex-1 rounded bg-slate-100">
            <div className="h-3 rounded" style={{ width: `${(d.value / total) * 100}%`, background: SERIES[i % SERIES.length] }} />
          </div>
          <span className="w-12 text-right text-slate-700">{((d.value / total) * 100).toFixed(0)}%</span>
        </div>
      ))}
    </div>
  );
}

export { Cell };
