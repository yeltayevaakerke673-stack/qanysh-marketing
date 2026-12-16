import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { env, requireConfigured } from "@/lib/env";
import { attribute } from "./sheets";

/**
 * amoCRM (API v4, long-lived token of a private integration). Read-only:
 * leads of the selected pipelines → `leads`, leads in the "won" status (142) → `sales` (amount = lead budget).
 *
 * Qualification rule (amoCRM keeps no stage history, so this is stated, not guessed):
 * - won → qualified + contacted
 * - lost with a "not target" loss reason (spam, duplicate, other city, vacancy, not target) → not qualified
 * - lost with any other reason → qualified + contacted
 * - active lead in the pipeline's first stage → new; in any later stage → qualified + contacted
 */
const WON = 142;
const LOST = 143;
const NOT_TARGET = ["не целев", "спам", "дубль", "другой город", "вакансия", "мақсатты емес", "spam", "duplicate"];

type AmoStatus = { id: number; name: string; sort: number; type: number };
type AmoPipeline = { id: number; name: string; _embedded: { statuses: AmoStatus[] } };
type AmoField = { field_code?: string | null; field_name?: string; values?: { value?: unknown }[] };
type AmoLead = {
  id: number;
  name?: string;
  price?: number | null;
  status_id: number;
  pipeline_id: number;
  created_at: number;
  closed_at?: number | null;
  updated_at: number;
  custom_fields_values?: AmoField[] | null;
  _embedded?: { loss_reason?: { name?: string }[] };
};

const base = () => `https://${env.amocrm.subdomain}.amocrm.ru/api/v4`;

async function amo<T>(path: string, params: Record<string, string | string[]> = {}): Promise<T | null> {
  const u = new URL(base() + path);
  for (const [k, v] of Object.entries(params)) for (const x of Array.isArray(v) ? v : [v]) u.searchParams.append(k, x);
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(u, { headers: { Authorization: `Bearer ${env.amocrm.token}` }, cache: "no-store" });
    if (res.status === 204) return null;
    if (res.status === 429) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; }
    if (res.status === 401) throw new Error("amoCRM: token rejected (401). Create a new long-lived token in the private integration.");
    if (!res.ok) throw new Error(`amoCRM ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return (await res.json()) as T;
  }
  throw new Error("amoCRM: rate limited (429) three times.");
}

export async function listPipelines(): Promise<AmoPipeline[]> {
  requireConfigured("amocrm");
  const r = await amo<{ _embedded: { pipelines: AmoPipeline[] } }>("/leads/pipelines");
  return r?._embedded.pipelines ?? [];
}

function field(l: AmoLead, ...keys: string[]): string | undefined {
  const want = keys.map((k) => k.toLowerCase());
  for (const f of l.custom_fields_values ?? []) {
    const code = (f.field_code ?? "").toLowerCase();
    const name = (f.field_name ?? "").toLowerCase();
    if (want.includes(code) || want.includes(name)) {
      const v = f.values?.[0]?.value;
      if (v != null && String(v).trim() !== "") return String(v).trim();
    }
  }
  return undefined;
}

/** Converts a CRM amount to the workspace (ad account) currency. Throws if the currencies differ and no rate is set. */
export function toWorkspaceCurrency(amount: number, crmCurrency: string, wsCurrency: string, fx: number | undefined): number {
  if (crmCurrency.toUpperCase() === wsCurrency.toUpperCase()) return amount;
  if (!fx || !(fx > 0)) {
    throw new Error(`CRM amounts are in ${crmCurrency}, ads in ${wsCurrency}: set FX_CRM_PER_AD_CURRENCY (how many ${crmCurrency} per 1 ${wsCurrency}).`);
  }
  return Math.round((amount / fx) * 100) / 100;
}

export function classifyAmoLead(l: Pick<AmoLead, "status_id" | "_embedded">, firstStageIds: Set<number>) {
  if (l.status_id === WON) return { status: "won" as const, qualified: true, contacted: true };
  if (l.status_id === LOST) {
    const reason = (l._embedded?.loss_reason?.[0]?.name ?? "").toLowerCase();
    const notTarget = NOT_TARGET.some((k) => reason.includes(k));
    return { status: "lost" as const, qualified: !notTarget, contacted: !notTarget };
  }
  if (firstStageIds.has(l.status_id)) return { status: "new" as const, qualified: false, contacted: false };
  return { status: "contacted" as const, qualified: true, contacted: true };
}

export async function syncAmo(workspaceId: number): Promise<{ leads: number; sales: number }> {
  requireConfigured("amocrm");
  const ws = await db.query.workspaces.findFirst({ where: eq(schema.workspaces.id, workspaceId) });
  if (!ws) throw new Error("workspace not found");

  const pipelines = (await listPipelines()).filter((p) => env.amocrm.pipelineIds.length === 0 || env.amocrm.pipelineIds.includes(String(p.id)));
  if (pipelines.length === 0) throw new Error("amoCRM: no pipelines matched AMOCRM_PIPELINE_IDS.");
  // First working stage of each pipeline = lowest sort among regular statuses (type 0), excluding won/lost.
  const firstStageIds = new Set<number>();
  for (const p of pipelines) {
    const regular = p._embedded.statuses.filter((s) => s.id !== WON && s.id !== LOST).sort((a, b) => a.sort - b.sort);
    for (const s of regular) { if (s.type === 1) firstStageIds.add(s.id); } // "unsorted" stage
    const first = regular.find((s) => s.type === 0);
    if (first) firstStageIds.add(first.id);
  }

  // Incremental: since last successful sync minus 2 days; first sync: everything.
  const integ = await db.query.integrations.findFirst({ where: and(eq(schema.integrations.workspaceId, workspaceId), eq(schema.integrations.kind, "amocrm")) });
  const since = integ?.lastSyncedAt ? Math.floor(integ.lastSyncedAt.getTime() / 1000) - 2 * 86400 : null;

  let leadsN = 0, salesN = 0;
  for (let page = 1; page < 400; page++) {
    const params: Record<string, string | string[]> = { limit: "250", page: String(page), with: "loss_reason", "filter[pipeline_id][]": pipelines.map((p) => String(p.id)) };
    if (since) params["filter[updated_at][from]"] = String(since);
    const r = await amo<{ _embedded: { leads: AmoLead[] } }>("/leads", params);
    const batch = r?._embedded.leads ?? [];
    if (batch.length === 0) break;

    for (const l of batch) {
      const c = classifyAmoLead(l, firstStageIds);
      const utmSource = field(l, "utm_source");
      const utmCampaign = field(l, "utm_campaign");
      const utmContent = field(l, "utm_content");
      const a = await attribute(workspaceId, {
        campaign: field(l, "campaign_id", "fb_campaign_id"),
        adset: field(l, "adset_id", "fb_adset_id"),
        ad: field(l, "ad_id", "fb_ad_id"),
        utmCampaign,
        utmContent,
      });
      const v = {
        workspaceId, externalId: `amo:${l.id}`, source: "crm" as const, createdAt: new Date(l.created_at * 1000),
        name: l.name ?? null,
        campaignMetaId: a.campaign, adsetMetaId: a.adset, adMetaId: a.ad, creativeId: a.creativeId,
        utmSource: utmSource ?? null, utmCampaign: utmCampaign ?? null, utmContent: utmContent ?? null,
        fbclid: field(l, "fbclid") ?? null,
        attribution: a.attribution, status: c.status, qualified: c.qualified, contacted: c.contacted,
      };
      const [row] = await db.insert(schema.leads).values(v)
        .onConflictDoUpdate({ target: [schema.leads.workspaceId, schema.leads.externalId], set: v })
        .returning({ id: schema.leads.id });
      leadsN++;

      const saleExt = `amo:${l.id}`;
      if (l.status_id === WON) {
        const amount = toWorkspaceCurrency(Number(l.price ?? 0), env.amocrm.currency, ws.currency, env.fxCrmPerAdCurrency);
        const s = {
          workspaceId, externalId: saleExt, leadId: row.id, amount,
          soldAt: new Date((l.closed_at ?? l.updated_at) * 1000), paymentStatus: "paid" as const, source: "crm" as const,
        };
        await db.insert(schema.sales).values(s).onConflictDoUpdate({ target: [schema.sales.workspaceId, schema.sales.externalId], set: s });
        salesN++;
      } else {
        // Lead moved out of "won": remove the sale we created earlier.
        await db.delete(schema.sales).where(and(eq(schema.sales.workspaceId, workspaceId), eq(schema.sales.externalId, saleExt)));
      }
    }
    if (batch.length < 250) break;
  }
  return { leads: leadsN, sales: salesN };
}
