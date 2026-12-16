"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import type { CompositionConfig, ElementKey, Format, LayoutKey } from "@/lib/creative/types";
import { saveVariant, generateVariantBackground } from "@/app/actions/creative";

type VariantInfo = { id: number; format: Format; version: number; config: CompositionConfig; backgroundPrompt: string | null };
type AssetInfo = { id: number; kind: string; name: string; consentConfirmed: boolean };
type AchInfo = { id: number; studentName: string; result: string; verified: boolean; consentConfirmed: boolean };

export type EditorLabels = {
  post: string; story: string; headline: string; subheadline: string; body: string; cta: string; footer: string;
  layout: string; colors: string; background: string; genBackground: string; logo: string; photos: string; position: string;
  save: string; newVariant: string; download: string; textNote: string; consentRequired: string; achievements: string; keyNeeded: string;
};

const ELEMENTS: ElementKey[] = ["logo", "headline", "subheadline", "body", "photos", "cta", "footer"];
const LAYOUTS: LayoutKey[] = ["hero", "split", "achievements", "bold"];

export function CreativeEditor({
  variants, assets, achievements, labels, imageReady,
}: { variants: VariantInfo[]; assets: AssetInfo[]; achievements: AchInfo[]; labels: EditorLabels; imageReady: boolean }) {
  const router = useRouter();
  const latest = (f: Format) => variants.filter((v) => v.format === f).sort((a, b) => b.version - a.version)[0];
  const [format, setFormat] = useState<Format>("post");
  const [variantId, setVariantId] = useState<number>(latest("post")?.id);
  const current = variants.find((v) => v.id === variantId)!;
  const [cfg, setCfg] = useState<CompositionConfig>(current.config);
  const [bgPrompt, setBgPrompt] = useState(current.backgroundPrompt ?? "");
  const [preview, setPreview] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [el, setEl] = useState<ElementKey>("headline");
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useMemo(() => JSON.stringify(cfg) !== JSON.stringify(current.config), [cfg, current]);

  useEffect(() => {
    setCfg(current.config);
    setBgPrompt(current.backgroundPrompt ?? "");
  }, [variantId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const res = await fetch("/api/creatives/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cfg) });
      if (!res.ok) { setMsg(await res.text()); return; }
      const w = res.headers.get("X-Render-Warnings");
      setWarnings(w ? JSON.parse(decodeURIComponent(w)) : []);
      const url = URL.createObjectURL(await res.blob());
      setPreview((old) => { if (old) URL.revokeObjectURL(old); return url; });
    }, 350);
  }, [cfg]);

  const set = <K extends keyof CompositionConfig>(k: K, v: CompositionConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const setText = (k: keyof CompositionConfig["texts"], v: string) => setCfg((c) => ({ ...c, texts: { ...c.texts, [k]: v } }));
  const setColor = (k: keyof CompositionConfig["colors"], v: string) => setCfg((c) => ({ ...c, colors: { ...c.colors, [k]: v } }));
  const off = cfg.offsets[el] ?? { dx: 0, dy: 0, scale: 1 };
  const setOff = (patch: Partial<typeof off>) => setCfg((c) => ({ ...c, offsets: { ...c.offsets, [el]: { ...off, ...patch } } }));

  const switchFormat = (f: Format) => { setFormat(f); setVariantId(latest(f).id); };

  const save = (asNew: boolean) =>
    start(async () => {
      const r = await saveVariant(variantId, cfg, asNew);
      setMsg(r.ok ? "✓" : r.error);
      if (r.ok && r.data) { router.refresh(); if (asNew) setVariantId(r.data.id); }
    });

  const genBg = () =>
    start(async () => {
      setMsg("…");
      const r = await generateVariantBackground(variantId, bgPrompt);
      if (!r.ok) { setMsg(r.error); return; }
      set("backgroundAssetId", r.data!.assetId);
      setMsg("✓");
      router.refresh();
    });

  const versions = variants.filter((v) => v.format === format).sort((a, b) => b.version - a.version);
  const backgrounds = assets.filter((a) => a.kind === "background" || a.kind === "photo");
  const logos = assets.filter((a) => a.kind === "logo");
  const photos = assets.filter((a) => a.kind === "photo");

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["post", "story"] as Format[]).map((f) => (
            <button key={f} onClick={() => switchFormat(f)} className={clsx("btn", format === f ? "bg-slate-900 text-white" : "btn-secondary")}>
              {f === "post" ? labels.post : labels.story}
            </button>
          ))}
          <select className="input w-auto" value={variantId} onChange={(e) => setVariantId(Number(e.target.value))}>
            {versions.map((v) => <option key={v.id} value={v.id}>v{v.version}</option>)}
          </select>
          <span className="text-xs text-slate-500">{labels.textNote}</span>
        </div>
        <div className="flex justify-center rounded-xl bg-slate-200 p-4">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="preview" className={clsx("rounded shadow-lg", format === "post" ? "max-h-[720px]" : "max-h-[820px]")} />
          ) : (
            <div className="h-96 w-72 animate-pulse rounded bg-slate-300" />
          )}
        </div>
        {warnings.length > 0 && (
          <ul className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{warnings.map((w) => <li key={w}>⚠ {w}</li>)}</ul>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={pending || !dirty} onClick={() => save(false)}>{labels.save}</button>
          <button className="btn-secondary" disabled={pending} onClick={() => save(true)}>{labels.newVariant}</button>
          <a className={clsx("btn-secondary", dirty && "pointer-events-none opacity-50")} href={`/api/creatives/variants/${variantId}/render?fmt=png&download=1`}>{labels.download} PNG</a>
          <a className={clsx("btn-secondary", dirty && "pointer-events-none opacity-50")} href={`/api/creatives/variants/${variantId}/render?fmt=jpg&download=1`}>{labels.download} JPG</a>
          {msg && <span className="self-center text-sm text-slate-600">{msg}</span>}
        </div>
      </div>

      <div className="space-y-4">
        <div className="card space-y-2">
          {(["headline", "subheadline", "body", "cta", "location"] as const).map((k) => (
            <div key={k}>
              <label className="label">{k === "location" ? labels.footer : labels[k]}</label>
              {k === "body" ? (
                <textarea className="input" rows={3} value={cfg.texts[k]} onChange={(e) => setText(k, e.target.value)} />
              ) : (
                <input className="input" value={cfg.texts[k]} onChange={(e) => setText(k, e.target.value)} />
              )}
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">Brand</label>
              <input className="input" value={cfg.texts.brand} onChange={(e) => setText("brand", e.target.value)} />
            </div>
            <div>
              <label className="label">Tagline</label>
              <input className="input" value={cfg.texts.tagline} onChange={(e) => setText("tagline", e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label">{labels.headline} px: {cfg.headlineSize}</label>
            <input type="range" min={40} max={130} value={cfg.headlineSize} onChange={(e) => set("headlineSize", Number(e.target.value))} className="w-full" />
          </div>
        </div>

        <div className="card space-y-2">
          <label className="label">{labels.layout}</label>
          <div className="flex flex-wrap gap-1">
            {LAYOUTS.map((l) => (
              <button key={l} onClick={() => set("layout", l)} className={clsx("btn py-1 text-xs", cfg.layout === l ? "bg-brand-600 text-white" : "btn-secondary")}>{l}</button>
            ))}
          </div>
          <label className="label mt-2">{labels.colors}</label>
          <div className="grid grid-cols-5 gap-2">
            {(Object.keys(cfg.colors) as (keyof CompositionConfig["colors"])[]).map((k) => (
              <label key={k} className="text-center text-[10px] text-slate-500">
                <input type="color" value={cfg.colors[k]} onChange={(e) => setColor(k, e.target.value)} className="h-8 w-full cursor-pointer rounded" />
                {k}
              </label>
            ))}
          </div>
        </div>

        <div className="card space-y-2">
          <label className="label">{labels.background}</label>
          <select className="input" value={cfg.backgroundAssetId ?? ""} onChange={(e) => set("backgroundAssetId", e.target.value ? Number(e.target.value) : null)}>
            <option value="">— gradient —</option>
            {backgrounds.map((a) => (
              <option key={a.id} value={a.id} disabled={a.kind === "photo" && !a.consentConfirmed}>
                #{a.id} {a.name}{a.kind === "photo" && !a.consentConfirmed ? " (no consent)" : ""}
              </option>
            ))}
          </select>
          <label className="label">Overlay {Math.round(cfg.overlay * 100)}%</label>
          <input type="range" min={0} max={90} value={Math.round(cfg.overlay * 100)} onChange={(e) => set("overlay", Number(e.target.value) / 100)} className="w-full" />
          <textarea className="input text-xs" rows={2} placeholder="Background prompt (EN)" value={bgPrompt} onChange={(e) => setBgPrompt(e.target.value)} />
          <button className="btn-secondary w-full justify-center" disabled={pending || !imageReady} onClick={genBg} title={imageReady ? undefined : labels.keyNeeded}>
            ✨ {labels.genBackground}
          </button>
          {!imageReady && <p className="text-xs text-amber-700">{labels.keyNeeded}: OPENAI_API_KEY</p>}
        </div>

        <div className="card space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={cfg.showLogo} onChange={(e) => set("showLogo", e.target.checked)} /> {labels.logo}
          </label>
          <select className="input" value={cfg.logoAssetId ?? ""} onChange={(e) => set("logoAssetId", e.target.value ? Number(e.target.value) : null)}>
            <option value="">— Q —</option>
            {logos.map((a) => <option key={a.id} value={a.id}>#{a.id} {a.name}</option>)}
          </select>
          <label className="label mt-2">{labels.photos}</label>
          <p className="text-xs text-slate-500">{labels.consentRequired}</p>
          <div className="max-h-32 space-y-1 overflow-auto">
            {photos.map((a) => (
              <label key={a.id} className={clsx("flex items-center gap-2 text-xs", !a.consentConfirmed && "text-slate-400")}>
                <input
                  type="checkbox"
                  disabled={!a.consentConfirmed}
                  checked={cfg.photoAssetIds.includes(a.id)}
                  onChange={(e) => set("photoAssetIds", e.target.checked ? [...cfg.photoAssetIds, a.id].slice(0, 4) : cfg.photoAssetIds.filter((x) => x !== a.id))}
                />
                #{a.id} {a.name} {!a.consentConfirmed && "(no consent)"}
              </label>
            ))}
          </div>
          <label className="label mt-2">{labels.achievements}</label>
          <div className="max-h-32 space-y-1 overflow-auto">
            {achievements.map((a) => {
              const ok = a.verified && a.consentConfirmed;
              return (
                <label key={a.id} className={clsx("flex items-center gap-2 text-xs", !ok && "text-slate-400")}>
                  <input
                    type="checkbox"
                    disabled={!ok}
                    checked={cfg.achievementIds.includes(a.id)}
                    onChange={(e) => set("achievementIds", e.target.checked ? [...cfg.achievementIds, a.id].slice(0, 4) : cfg.achievementIds.filter((x) => x !== a.id))}
                  />
                  {a.studentName} — {a.result} {!ok && "(not verified / no consent)"}
                </label>
              );
            })}
          </div>
        </div>

        <div className="card space-y-2">
          <label className="label">{labels.position}</label>
          <select className="input" value={el} onChange={(e) => setEl(e.target.value as ElementKey)}>
            {ELEMENTS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          {(["dx", "dy"] as const).map((k) => (
            <div key={k}>
              <label className="text-xs text-slate-500">{k}: {off[k]}px</label>
              <input type="range" min={-400} max={400} value={off[k]} onChange={(e) => setOff({ [k]: Number(e.target.value) })} className="w-full" />
            </div>
          ))}
          <div>
            <label className="text-xs text-slate-500">scale: {off.scale.toFixed(2)}</label>
            <input type="range" min={50} max={180} value={Math.round(off.scale * 100)} onChange={(e) => setOff({ scale: Number(e.target.value) / 100 })} className="w-full" />
          </div>
          <button className="btn-secondary text-xs" onClick={() => setCfg((c) => { const o = { ...c.offsets }; delete o[el]; return { ...c, offsets: o }; })}>reset</button>
        </div>
      </div>
    </div>
  );
}
