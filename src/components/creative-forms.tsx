"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createCreativeWithAI, createCreativeManual, uploadAsset, saveAchievement } from "@/app/actions/creative";
import { linkAdToCreative } from "@/app/actions/target";
import { ActionForm } from "./forms";

export function AiBriefForm({ labels, ready, placeholder }: { labels: { aiBrief: string; idea: string; keyNeeded: string }; ready: boolean; placeholder: string }) {
  const router = useRouter();
  const [idea, setIdea] = useState("");
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <label className="label">{labels.idea}</label>
      <textarea className="input" rows={4} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder={placeholder} />
      <div className="flex items-center gap-2">
        <button
          className="btn-primary"
          disabled={!ready || pending || idea.trim().length < 10}
          onClick={() =>
            start(async () => {
              setErr(null);
              const r = await createCreativeWithAI(idea);
              if (!r.ok) setErr(r.error);
              else router.push(`/creative/${r.data!.id}`);
            })
          }
        >
          {pending ? "…" : `✨ ${labels.aiBrief}`}
        </button>
        {!ready && <span className="text-xs text-amber-700">{labels.keyNeeded}: ANTHROPIC_API_KEY</span>}
        {err && <span className="text-xs text-rose-600">{err}</span>}
      </div>
    </div>
  );
}

export function ManualCreativeForm({ l }: { l: Record<string, string> }) {
  const router = useRouter();
  return (
    <ActionForm
      action={async (fd) => {
        const r = await createCreativeManual(fd);
        if (r.ok) router.push(`/creative/${r.data!.id}`);
        return r;
      }}
      submit={l.create}
      className="grid gap-2 md:grid-cols-2"
    >
      <input className="input md:col-span-2" name="title" placeholder={l.title} required />
      <input className="input" name="audience" placeholder={l.audience} />
      <input className="input" name="pain" placeholder={l.pain} />
      <input className="input md:col-span-2" name="hypothesis" placeholder={l.hypothesis} />
      <input className="input" name="headline" placeholder={l.headline} required />
      <input className="input" name="subheadline" placeholder={l.subheadline} />
      <textarea className="input md:col-span-2" name="body" placeholder={l.body} rows={2} />
      <input className="input" name="cta" placeholder={l.cta} />
      <input className="input" name="keyIdea" placeholder={l.keyIdea} />
      <input className="input md:col-span-2" name="visualConcept" placeholder={l.visual} />
    </ActionForm>
  );
}

export function UploadAssetForm({ l }: { l: Record<string, string> }) {
  const [kind, setKind] = useState("photo");
  return (
    <ActionForm action={uploadAsset} submit={l.upload}>
      <select name="kind" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
        <option value="photo">photo</option>
        <option value="logo">logo</option>
        <option value="background">background</option>
      </select>
      <input type="file" name="file" accept="image/png,image/jpeg,image/webp" className="text-sm" required />
      {kind === "photo" && (
        <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          <label className="flex items-start gap-2">
            <input type="checkbox" name="consent" /> {l.consent}
          </label>
          <input name="consentNote" className="input mt-1 text-xs" placeholder={l.consentNote} />
        </div>
      )}
    </ActionForm>
  );
}

export function AchievementForm({ l, photos }: { l: Record<string, string>; photos: { id: number; name: string }[] }) {
  return (
    <ActionForm action={saveAchievement} submit={l.save} className="grid gap-2 md:grid-cols-2">
      <input className="input" name="studentName" placeholder={l.studentName} required />
      <input className="input" name="grade" placeholder={l.grade} />
      <input className="input" name="school" placeholder={l.school} />
      <input className="input" name="result" placeholder={l.result} required />
      <select name="photoAssetId" className="input md:col-span-2">
        <option value="">— photo —</option>
        {photos.map((p) => <option key={p.id} value={p.id}>#{p.id} {p.name}</option>)}
      </select>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="verified" /> {l.verified}</label>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="consent" /> {l.consent}</label>
      <input className="input md:col-span-2" name="note" placeholder={l.note} />
    </ActionForm>
  );
}

export function LinkAdSelect({ adMetaId, creativeId, creatives }: { adMetaId: string; creativeId: number | null; creatives: { id: number; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select
      className="input w-44 py-1 text-xs"
      disabled={pending}
      value={creativeId ?? ""}
      onChange={(e) =>
        start(async () => {
          await linkAdToCreative(adMetaId, e.target.value ? Number(e.target.value) : null);
          router.refresh();
        })
      }
    >
      <option value="">—</option>
      {creatives.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
    </select>
  );
}
