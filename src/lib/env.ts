import "server-only";
import { createHash } from "node:crypto";

/**
 * Server-side configuration. Nothing in this file is ever sent to the browser:
 * pages only receive the boolean "configured" status from integrationStatus().
 */
const v = (k: string) => {
  const x = process.env[k];
  return x && x.trim() !== "" ? x.trim() : undefined;
};

const vercelUrl = v("VERCEL_PROJECT_PRODUCTION_URL");

/**
 * Session signing key. AUTH_SECRET wins; on a hosted deploy without it, a key is derived from
 * ACCESS_PASSWORD + DATABASE_URL (both server-only secrets), so changing the password logs everyone out.
 */
function deriveAuthSecret(): string | undefined {
  const explicit = v("AUTH_SECRET");
  if (explicit) return explicit;
  const pw = v("ACCESS_PASSWORD");
  const dbUrl = v("DATABASE_URL") ?? v("POSTGRES_URL");
  if (!pw || !dbUrl) return undefined;
  return createHash("sha256").update(`qoa-session|${pw}|${dbUrl}`).digest("hex");
}

export const env = {
  appUrl: v("APP_URL") ?? (vercelUrl ? `https://${vercelUrl}` : "http://localhost:3000"),
  authSecret: deriveAuthSecret(),
  /** Owner password login (used until Google OAuth is configured, or alongside it). */
  accessPassword: v("ACCESS_PASSWORD"),
  allowedEmails: (v("ALLOWED_EMAILS") ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  allowDemoLogin: v("ALLOW_DEMO_LOGIN") === "true",
  cronSecret: v("CRON_SECRET"),

  google: {
    clientId: v("GOOGLE_CLIENT_ID"),
    clientSecret: v("GOOGLE_CLIENT_SECRET"),
    serviceAccountJson: v("GOOGLE_SERVICE_ACCOUNT_JSON"),
    sheetId: v("GOOGLE_SHEETS_SPREADSHEET_ID"),
    leadsRange: v("GOOGLE_SHEETS_LEADS_RANGE") ?? "Leads!A1:Z",
    salesRange: v("GOOGLE_SHEETS_SALES_RANGE") ?? "Sales!A1:Z",
    exportSheet: v("GOOGLE_SHEETS_EXPORT_SHEET") ?? "Qanysh Report",
  },

  meta: {
    apiVersion: v("META_API_VERSION") ?? "v26.0",
    accessToken: v("META_ACCESS_TOKEN"),
    adAccountId: v("META_AD_ACCOUNT_ID"),
    igBusinessAccountId: v("META_IG_BUSINESS_ACCOUNT_ID"),
  },

  anthropic: {
    apiKey: v("ANTHROPIC_API_KEY"),
    model: v("AI_MODEL") ?? "claude-opus-5-5",
  },

  image: {
    provider: (v("IMAGE_PROVIDER") ?? "openai") as "openai" | "none",
    openaiKey: v("OPENAI_API_KEY"),
    model: v("IMAGE_MODEL") ?? "gpt-image-2.6",
  },

  /** Owner's Google Sheet read as a link-shared CSV export (no keys). Daily totals tab + monthly tab. */
  sheetDaily: {
    gid: v("SHEET_DAILY_GID"),
    monthlyGid: v("SHEET_MONTHLY_GID"),
    /** "Таргет&Продажа" tab: daily ad totals typed by the owner. Used only while META_ACCESS_TOKEN is not set. */
    adsGid: v("SHEET_ADS_GID") ?? "354395443",
    project: v("SHEET_PROJECT") ?? "Астана",
  },
  /** Content plan tabs in the same Google Sheet, "Name:gid" comma-separated. */
  contentPlanTabs: (v("CONTENT_PLAN_TABS") ?? "Астана:7101,Онлайн ҰБТ:7102")
    .split(",")
    .map((x) => x.split(":").map((s) => s.trim()))
    .filter((x) => x.length === 2 && x[0] && /^\d+$/.test(x[1]))
    .map(([name, gid]) => ({ name, gid })),
  crmCurrency: v("CRM_CURRENCY") ?? "KZT",
  /** CRM-currency units per 1 unit of the Meta ad account currency (e.g. 460 ₸ per $). Used only when they differ. */
  fxCrmPerAdCurrency: v("FX_CRM_PER_AD_CURRENCY") ? Number(v("FX_CRM_PER_AD_CURRENCY")) : undefined,

  figma: {
    token: v("FIGMA_TOKEN"),
    fileKey: v("FIGMA_BRAND_FILE_KEY"),
  },
};

export type IntegrationKey = "auth" | "meta_ads" | "instagram" | "google_sheets" | "sheet_daily" | "llm" | "image" | "figma" | "cron";

export type IntegrationState = {
  key: IntegrationKey;
  configured: boolean;
  missing: string[];
};

/** Which env vars each integration needs. Used by Settings to say exactly what is missing. */
export function integrationStatus(): IntegrationState[] {
  const check = (key: IntegrationKey, pairs: [string, unknown][]): IntegrationState => {
    const missing = pairs.filter(([, val]) => !val).map(([name]) => name);
    return { key, configured: missing.length === 0, missing };
  };
  return [
    check("auth", [
      ["AUTH_SECRET", env.authSecret],
      ["GOOGLE_CLIENT_ID", env.google.clientId],
      ["GOOGLE_CLIENT_SECRET", env.google.clientSecret],
      ["ALLOWED_EMAILS", env.allowedEmails.length > 0],
    ]),
    check("meta_ads", [
      ["META_ACCESS_TOKEN", env.meta.accessToken],
      ["META_AD_ACCOUNT_ID", env.meta.adAccountId],
    ]),
    check("instagram", [
      ["META_ACCESS_TOKEN", env.meta.accessToken],
      ["META_IG_BUSINESS_ACCOUNT_ID", env.meta.igBusinessAccountId],
    ]),
    check("google_sheets", [
      ["GOOGLE_SERVICE_ACCOUNT_JSON", env.google.serviceAccountJson],
      ["GOOGLE_SHEETS_SPREADSHEET_ID", env.google.sheetId],
    ]),
    check("sheet_daily", [
      ["GOOGLE_SHEETS_SPREADSHEET_ID", env.google.sheetId],
      ["SHEET_DAILY_GID", env.sheetDaily.gid],
    ]),
    check("llm", [["ANTHROPIC_API_KEY", env.anthropic.apiKey]]),
    check("image", [["OPENAI_API_KEY", env.image.provider === "openai" ? env.image.openaiKey : undefined]]),
    check("figma", [
      ["FIGMA_TOKEN", env.figma.token],
      ["FIGMA_BRAND_FILE_KEY", env.figma.fileKey],
    ]),
    check("cron", [["CRON_SECRET", env.cronSecret]]),
  ];
}

export function isConfigured(key: IntegrationKey): boolean {
  return integrationStatus().find((s) => s.key === key)?.configured ?? false;
}

export class NotConfiguredError extends Error {
  constructor(public integration: IntegrationKey, public missing: string[]) {
    super(`Integration "${integration}" is not configured. Missing: ${missing.join(", ")}`);
  }
}

export function requireConfigured(key: IntegrationKey) {
  const s = integrationStatus().find((x) => x.key === key)!;
  if (!s.configured) throw new NotConfiguredError(key, s.missing);
}
