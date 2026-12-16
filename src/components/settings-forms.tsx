"use client";
import { ActionForm, ActionButton } from "@/components/forms";
import { saveBrandKit } from "@/app/actions/creative";
import { saveSheetsMapping, importFigmaLogo } from "@/app/actions/sales";

type Kit = { brandName: string; tagline: string; location: string; colors: Record<string, string>; logoAssetId: number | null };

export function BrandKitForm({ kit, logos, l }: { kit: Kit; logos: { id: number; name: string }[]; l: Record<string, string> }) {
  return (
    <ActionForm action={saveBrandKit} submit={l.save} resetOnSuccess={false}>
      <div className="grid gap-2 md:grid-cols-3">
        <label className="text-xs">{l.brandName}<input name="brandName" className="input" defaultValue={kit.brandName} /></label>
        <label className="text-xs">Tagline<input name="tagline" className="input" defaultValue={kit.tagline} /></label>
        <label className="text-xs">{l.location}<input name="location" className="input" defaultValue={kit.location} /></label>
      </div>
      <div className="flex flex-wrap gap-3">
        {(["primary", "secondary", "accent", "text", "background"] as const).map((k) => (
          <label key={k} className="flex items-center gap-1 text-xs">
            <input type="color" name={k} defaultValue={kit.colors[k] ?? "#000000"} className="h-8 w-10 rounded border" /> {k}
          </label>
        ))}
      </div>
      <label className="block text-xs">{l.logo}
        <select name="logoAssetId" className="input" defaultValue={kit.logoAssetId ?? ""}>
          <option value="">—</option>
          {logos.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
    </ActionForm>
  );
}

export function SheetsMappingForm({ mapping, leadFields, saleFields, l }: { mapping: { leads: Record<string, string>; sales: Record<string, string> }; leadFields: readonly string[]; saleFields: readonly string[]; l: Record<string, string> }) {
  return (
    <ActionForm action={saveSheetsMapping} submit={l.save} resetOnSuccess={false}>
      <div className="grid gap-4 md:grid-cols-2">
        {([["leads", leadFields], ["sales", saleFields]] as const).map(([tab, fields]) => (
          <div key={tab}>
            <h4 className="mb-1 text-xs font-semibold uppercase text-slate-500">{tab === "leads" ? "Leads" : "Sales"}</h4>
            <div className="space-y-1">
              {fields.map((f) => (
                <label key={f} className="grid grid-cols-[130px_1fr] items-center gap-2 text-xs">
                  <code>{f}</code>
                  <input name={`${tab}.${f}`} className="input py-1 text-xs" defaultValue={mapping[tab][f] ?? ""} />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </ActionForm>
  );
}

export function FigmaFrameButton({ id, label }: { id: string; label: string }) {
  return <ActionButton label={label} action={() => importFigmaLogo(id)} />;
}
