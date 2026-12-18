/**
 * Pure metric formulas. Every ratio returns null when the denominator is 0 or missing,
 * so the UI shows "—" instead of a made-up number.
 */
export type Totals = {
  spend: number;
  impressions: number;
  reach?: number;
  clicks: number;
  leads: number;
  purchases?: number;
  purchaseValue?: number;
};

export const ratio = (a: number | null | undefined, b: number | null | undefined, mult = 1): number | null =>
  a == null || b == null || b === 0 ? null : (a / b) * mult;

export const ctr = (t: Pick<Totals, "clicks" | "impressions">) => ratio(t.clicks, t.impressions, 100);
export const cpc = (t: Pick<Totals, "spend" | "clicks">) => ratio(t.spend, t.clicks);
export const cpm = (t: Pick<Totals, "spend" | "impressions">) => ratio(t.spend, t.impressions, 1000);
export const cpl = (spend: number, leads: number) => ratio(spend, leads);
export const cpa = (spend: number, conversions: number) => ratio(spend, conversions);
/** ROAS = revenue attributed to ads / ad spend. */
export const roas = (attributedRevenue: number, spend: number) => ratio(attributedRevenue, spend);
export const conversionRate = (to: number, from: number) => ratio(to, from, 100);

export function derive(t: Totals) {
  return {
    ...t,
    ctr: ctr(t),
    cpc: cpc(t),
    cpm: cpm(t),
    cpl: cpl(t.spend, t.leads),
    cpa: t.purchases != null ? cpa(t.spend, t.purchases) : null,
    roas: t.purchaseValue != null ? roas(t.purchaseValue, t.spend) : null,
  };
}

export function sumTotals<T extends Partial<Totals>>(rows: T[]): Totals {
  const z: Totals = { spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, purchases: 0, purchaseValue: 0 };
  for (const r of rows) {
    z.spend += Number(r.spend ?? 0);
    z.impressions += Number(r.impressions ?? 0);
    z.reach! += Number(r.reach ?? 0);
    z.clicks += Number(r.clicks ?? 0);
    z.leads += Number(r.leads ?? 0);
    z.purchases! += Number(r.purchases ?? 0);
    z.purchaseValue! += Number(r.purchaseValue ?? 0);
  }
  return z;
}

/**
 * Leads = form/site leads + messaging conversations started (WhatsApp / Instagram Direct / Messenger).
 * Meta's aggregated "lead" covers lead forms + pixel leads; when it's missing we sum those two instead
 * (never both, to avoid double counting). Messaging campaigns report their result as
 * "onsite_conversion.messaging_conversation_started_7d" ("Начало переписки"), which "lead" does not include.
 */
export const MESSAGING_STARTED = "onsite_conversion.messaging_conversation_started_7d";

export function leadParts(actions: { action_type: string; value: string }[] | undefined): { forms: number; messages: number } {
  if (!actions) return { forms: 0, messages: 0 };
  const get = (k: string) => Number(actions.find((a) => a.action_type === k)?.value ?? 0);
  const forms = actions.some((a) => a.action_type === "lead")
    ? get("lead")
    : get("onsite_conversion.lead_grouped") + get("offsite_conversion.fb_pixel_lead");
  return { forms, messages: get(MESSAGING_STARTED) };
}

export function leadsFromActions(actions: { action_type: string; value: string }[] | undefined): number {
  const p = leadParts(actions);
  return p.forms + p.messages;
}

export function purchasesFromActions(actions: { action_type: string; value: string }[] | undefined): number {
  if (!actions) return 0;
  const get = (k: string) => Number(actions.find((a) => a.action_type === k)?.value ?? 0);
  if (actions.some((a) => a.action_type === "purchase")) return get("purchase");
  return get("offsite_conversion.fb_pixel_purchase") + get("onsite_web_purchase");
}

/** Currencies Meta reports in whole units (no cents). All others use an offset of 100. */
const NO_OFFSET = new Set(["CLP", "COP", "CRC", "HUF", "ISK", "IDR", "JPY", "KRW", "PYG", "TWD", "VND"]);
export const budgetFromMeta = (minor: string | number | null | undefined, currency: string) =>
  minor == null || minor === "" ? null : Number(minor) / (NO_OFFSET.has(currency) ? 1 : 100);
export const budgetToMeta = (major: number, currency: string) =>
  Math.round(major * (NO_OFFSET.has(currency) ? 1 : 100));

/** Rule-based ad classification (deterministic, before any AI). */
export type AdVerdict = "scale" | "keep" | "watch" | "pause" | "learning";
export function classifyAd(
  ad: { spend: number; impressions: number; clicks: number; leads: number },
  baseline: { cpl: number | null; ctr: number | null },
): { verdict: AdVerdict; reason: string } {
  const adCtr = ctr(ad);
  const adCpl = cpl(ad.spend, ad.leads);
  if (ad.impressions < 1000) return { verdict: "learning", reason: "impressions<1000" };
  if (ad.leads === 0) {
    if (baseline.cpl != null && ad.spend >= 2 * baseline.cpl) return { verdict: "pause", reason: "spend≥2×avgCPL, 0 leads" };
    return { verdict: "watch", reason: "0 leads yet" };
  }
  if (baseline.cpl != null && adCpl != null) {
    if (adCpl <= 0.7 * baseline.cpl && ad.leads >= 3) return { verdict: "scale", reason: "CPL ≤70% of avg" };
    if (adCpl >= 1.6 * baseline.cpl) return { verdict: "pause", reason: "CPL ≥160% of avg" };
  }
  if (baseline.ctr != null && adCtr != null && adCtr < 0.5 * baseline.ctr) return { verdict: "watch", reason: "CTR <50% of avg" };
  return { verdict: "keep", reason: "within range" };
}
