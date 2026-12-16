import "server-only";
import { google } from "googleapis";
import { and, eq, or, ilike } from "drizzle-orm";
import { db, schema } from "@/db";
import { env, requireConfigured } from "@/lib/env";

/**
 * Google Sheets via a Service Account. The spreadsheet must be shared with the service account email.
 * Column mapping (header name → field) is stored per workspace in integrations.settings.mapping.
 */
export const LEAD_FIELDS = [
  "id", "created_at", "name", "campaign_id", "adset_id", "ad_id", "campaign_name", "utm_source", "utm_campaign",
  "utm_content", "fbclid", "status", "qualified", "contacted",
] as const;
export const SALE_FIELDS = ["id", "lead_id", "amount", "sold_at", "payment_status"] as const;

export type Mapping = { leads: Partial<Record<(typeof LEAD_FIELDS)[number], string>>; sales: Partial<Record<(typeof SALE_FIELDS)[number], string>> };

/** Default header names (Russian/Kazakh/English variants are matched case-insensitively). */
export const DEFAULT_MAPPING: Mapping = {
  leads: {
    id: "ID", created_at: "Дата", name: "Имя", campaign_id: "campaign_id", adset_id: "adset_id", ad_id: "ad_id",
    campaign_name: "Кампания", utm_source: "utm_source", utm_campaign: "utm_campaign", utm_content: "utm_content",
    fbclid: "fbclid", status: "Статус", qualified: "Квалифицирован", contacted: "Связались",
  },
  sales: { id: "ID", lead_id: "Lead ID", amount: "Сумма", sold_at: "Дата продажи", payment_status: "Оплата" },
};

function auth() {
  requireConfigured("google_sheets");
  const raw = env.google.serviceAccountJson!;
  const json = JSON.parse(raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")) as {
    client_email: string;
    private_key: string;
  };
  return new google.auth.JWT({ email: json.client_email, key: json.private_key, scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
}

export function serviceAccountEmail(): string | null {
  try {
    const raw = env.google.serviceAccountJson;
    if (!raw) return null;
    return (JSON.parse(raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")) as { client_email: string }).client_email;
  } catch {
    return null;
  }
}

async function readRange(range: string): Promise<Record<string, string>[]> {
  const sheets = google.sheets({ version: "v4", auth: auth() });
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: env.google.sheetId!, range, valueRenderOption: "FORMATTED_VALUE" });
  const [header, ...rows] = (res.data.values ?? []) as string[][];
  if (!header) return [];
  return rows
    .filter((r) => r.some((c) => String(c ?? "").trim() !== ""))
    .map((r) => Object.fromEntries(header.map((h, i) => [String(h).trim().toLowerCase(), String(r[i] ?? "").trim()])));
}

const pick = (row: Record<string, string>, header?: string) => (header ? row[header.trim().toLowerCase()] : undefined) || undefined;
const truthy = (v?: string) => !!v && ["1", "true", "да", "иә", "yes", "+", "✓"].includes(v.toLowerCase());

/** Parses dd.mm.yyyy[ hh:mm], yyyy-mm-dd[ hh:mm] (Almaty time). */
export function parseSheetDate(v?: string): Date | null {
  if (!v) return null;
  let m = v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(`${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T${(m[4] ?? "12").padStart(2, "0")}:${m[5] ?? "00"}:00+05:00`);
  m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T${(m[4] ?? "12").padStart(2, "0")}:${m[5] ?? "00"}:00+05:00`);
  return null;
}

export function parseAmount(v?: string): number | null {
  if (!v) return null;
  let c = v.replace(/[^\d,.-]/g, "");
  if (!/\d/.test(c)) return null;
  // "1,234.50" → thousands comma; "1234,50" → decimal comma
  c = c.includes(".") && c.includes(",") ? c.replace(/,/g, "") : c.replace(",", ".");
  const n = Number(c);
  return Number.isFinite(n) ? n : null;
}

const STATUS: Record<string, (typeof schema.leads.$inferInsert)["status"]> = {
  new: "new", "новый": "new", "жаңа": "new",
  qualified: "qualified", "квалифицирован": "qualified", "сапалы": "qualified",
  contacted: "contacted", "связались": "contacted", "байланыс": "contacted",
  trial: "trial", "пробный": "trial", "сынақ": "trial",
  won: "won", "оплатил": "won", "продажа": "won", "сатылды": "won",
  lost: "lost", "отказ": "lost", "бас тартты": "lost",
};
const PAY: Record<string, "paid" | "partial" | "pending" | "refunded"> = {
  paid: "paid", "оплачено": "paid", "төленді": "paid",
  partial: "partial", "частично": "partial", "жартылай": "partial",
  pending: "pending", "ожидает": "pending", "күтуде": "pending",
  refunded: "refunded", "возврат": "refunded", "қайтарылды": "refunded",
};

export async function getMapping(workspaceId: number): Promise<Mapping> {
  const row = await db.query.integrations.findFirst({
    where: and(eq(schema.integrations.workspaceId, workspaceId), eq(schema.integrations.kind, "google_sheets")),
  });
  const m = (row?.settings as { mapping?: Mapping } | undefined)?.mapping;
  return { leads: { ...DEFAULT_MAPPING.leads, ...(m?.leads ?? {}) }, sales: { ...DEFAULT_MAPPING.sales, ...(m?.sales ?? {}) } };
}

/**
 * Attribution: direct Meta ids from the sheet → "direct_ids"; otherwise utm_campaign / utm_content matched
 * against synced Meta campaign/ad ids or names → "utm"; otherwise "unknown" (shown as unknown in the UI).
 */
export async function attribute(workspaceId: number, l: { campaign?: string; adset?: string; ad?: string; campaignName?: string; utmCampaign?: string; utmContent?: string }) {
  if (l.campaign || l.ad) {
    let campaign = l.campaign ?? null, adset = l.adset ?? null;
    let creativeId: number | null = null;
    if (l.ad) {
      const ad = await db.query.ads.findFirst({ where: and(eq(schema.ads.workspaceId, workspaceId), eq(schema.ads.metaId, l.ad)) });
      if (ad) {
        campaign ??= ad.campaignMetaId;
        adset ??= ad.adsetMetaId;
        creativeId = ad.creativeId;
      }
    }
    return { campaign, adset, ad: l.ad ?? null, creativeId, attribution: "direct_ids" as const };
  }
  const key = l.utmCampaign ?? l.campaignName;
  if (key) {
    const camp = await db.query.adCampaigns.findFirst({
      where: and(eq(schema.adCampaigns.workspaceId, workspaceId), or(eq(schema.adCampaigns.metaId, key), ilike(schema.adCampaigns.name, key))),
    });
    if (camp) {
      let ad: typeof schema.ads.$inferSelect | undefined;
      if (l.utmContent) {
        ad = await db.query.ads.findFirst({
          where: and(eq(schema.ads.workspaceId, workspaceId), or(eq(schema.ads.metaId, l.utmContent), ilike(schema.ads.name, l.utmContent))),
        });
      }
      return { campaign: camp.metaId, adset: ad?.adsetMetaId ?? null, ad: ad?.metaId ?? null, creativeId: ad?.creativeId ?? null, attribution: "utm" as const };
    }
  }
  return { campaign: null, adset: null, ad: null, creativeId: null, attribution: "unknown" as const };
}

export async function syncSheets(workspaceId: number): Promise<{ leads: number; sales: number; skipped: number }> {
  const mapping = await getMapping(workspaceId);
  const [leadRows, saleRows] = await Promise.all([readRange(env.google.leadsRange), readRange(env.google.salesRange)]);
  let leadsN = 0, salesN = 0, skipped = 0;
  const idToLead = new Map<string, number>();

  for (const r of leadRows) {
    const ext = pick(r, mapping.leads.id);
    const createdAt = parseSheetDate(pick(r, mapping.leads.created_at));
    if (!ext || !createdAt) { skipped++; continue; }
    const statusRaw = (pick(r, mapping.leads.status) ?? "").toLowerCase();
    const status = STATUS[statusRaw] ?? "new";
    const a = await attribute(workspaceId, {
      campaign: pick(r, mapping.leads.campaign_id),
      adset: pick(r, mapping.leads.adset_id),
      ad: pick(r, mapping.leads.ad_id),
      campaignName: pick(r, mapping.leads.campaign_name),
      utmCampaign: pick(r, mapping.leads.utm_campaign),
      utmContent: pick(r, mapping.leads.utm_content),
    });
    const qualified = truthy(pick(r, mapping.leads.qualified)) || ["qualified", "contacted", "trial", "won"].includes(status);
    const contacted = truthy(pick(r, mapping.leads.contacted)) || ["contacted", "trial", "won"].includes(status);
    const v = {
      workspaceId, externalId: ext, source: "google_sheets" as const, createdAt,
      name: pick(r, mapping.leads.name) ?? null,
      campaignMetaId: a.campaign, adsetMetaId: a.adset, adMetaId: a.ad, creativeId: a.creativeId,
      utmSource: pick(r, mapping.leads.utm_source) ?? null,
      utmCampaign: pick(r, mapping.leads.utm_campaign) ?? null,
      utmContent: pick(r, mapping.leads.utm_content) ?? null,
      fbclid: pick(r, mapping.leads.fbclid) ?? null,
      attribution: a.attribution, status, qualified, contacted,
    };
    const [row] = await db.insert(schema.leads).values(v).onConflictDoUpdate({ target: [schema.leads.workspaceId, schema.leads.externalId], set: v }).returning({ id: schema.leads.id });
    idToLead.set(ext, row.id);
    leadsN++;
  }

  for (const r of saleRows) {
    const ext = pick(r, mapping.sales.id);
    const amount = parseAmount(pick(r, mapping.sales.amount));
    const soldAt = parseSheetDate(pick(r, mapping.sales.sold_at));
    if (!ext || amount == null || !soldAt) { skipped++; continue; }
    const leadExt = pick(r, mapping.sales.lead_id);
    let leadId = leadExt ? idToLead.get(leadExt) ?? null : null;
    if (leadExt && leadId == null) {
      const l = await db.query.leads.findFirst({ where: and(eq(schema.leads.workspaceId, workspaceId), eq(schema.leads.externalId, leadExt)) });
      leadId = l?.id ?? null;
    }
    const v = {
      workspaceId, externalId: ext, leadId, amount, soldAt,
      paymentStatus: PAY[(pick(r, mapping.sales.payment_status) ?? "").toLowerCase()] ?? "pending",
      source: "google_sheets" as const,
    };
    await db.insert(schema.sales).values(v).onConflictDoUpdate({ target: [schema.sales.workspaceId, schema.sales.externalId], set: v });
    salesN++;
  }
  return { leads: leadsN, sales: salesN, skipped };
}

/** Writes a report table to the export sheet (creates the tab if missing). */
export async function exportToSheet(title: string, rows: (string | number | null)[][]) {
  const a = auth();
  const sheets = google.sheets({ version: "v4", auth: a });
  const tab = env.google.exportSheet;
  const meta = await sheets.spreadsheets.get({ spreadsheetId: env.google.sheetId! });
  if (!meta.data.sheets?.some((s) => s.properties?.title === tab)) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId: env.google.sheetId!, requestBody: { requests: [{ addSheet: { properties: { title: tab } } }] } });
  }
  await sheets.spreadsheets.values.append({
    spreadsheetId: env.google.sheetId!,
    range: `'${tab}'!A1`,
    valueInputOption: "RAW",
    requestBody: { values: [[title, new Date().toISOString()], ...rows.map((r) => r.map((c) => c ?? "")), []] },
  });
}
