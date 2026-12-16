"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { actionCtx, audit } from "@/lib/workspace";
import { isConfigured } from "@/lib/env";
import { runSync, errMsg } from "@/lib/sync";
import { syncSheets, exportToSheet, LEAD_FIELDS, SALE_FIELDS, type Mapping } from "@/lib/integrations/sheets";
import { syncSheetDaily } from "@/lib/integrations/sheet-daily";
import { buildFacts } from "@/lib/ai/facts";
import { runReport } from "@/lib/ai/prompts";
import { getLang } from "@/lib/i18n-server";
import { exportNodePng } from "@/lib/integrations/figma";
import type { Result } from "./target";

export async function syncSheetsAction(): Promise<Result<{ leads: number; sales: number; skipped: number }>> {
  const ctx = await actionCtx();
  if (ctx.ws.mode === "demo") return { ok: false, error: "DEMO: real sync is disabled in demo mode." };
  if (!isConfigured("google_sheets")) return { ok: false, error: "Google Sheets is not connected (GOOGLE_SERVICE_ACCOUNT_JSON, GOOGLE_SHEETS_SPREADSHEET_ID)." };
  try {
    let out = { leads: 0, sales: 0, skipped: 0 };
    await runSync(ctx.ws.id, "google_sheets", async () => {
      out = await syncSheets(ctx.ws.id);
      return out.leads + out.sales;
    });
    revalidatePath("/", "layout");
    return { ok: true, data: out };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function syncSheetDailyAction(): Promise<Result<{ days: number; months: number; adDays: number }>> {
  const ctx = await actionCtx();
  if (ctx.ws.mode === "demo") return { ok: false, error: "DEMO: real sync is disabled in demo mode." };
  if (!isConfigured("sheet_daily")) return { ok: false, error: "Google Sheet is not set (GOOGLE_SHEETS_SPREADSHEET_ID, SHEET_DAILY_GID)." };
  try {
    let out = { days: 0, months: 0, adDays: 0 };
    await runSync(ctx.ws.id, "sheet_daily", async () => {
      out = await syncSheetDaily(ctx.ws.id);
      return out.days + out.months + out.adDays;
    });
    revalidatePath("/", "layout");
    return { ok: true, data: out };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function saveSheetsMapping(form: FormData): Promise<Result> {
  const ctx = await actionCtx();
  const mapping: Mapping = { leads: {}, sales: {} };
  for (const f of LEAD_FIELDS) { const v = String(form.get(`leads.${f}`) ?? "").trim(); if (v) mapping.leads[f] = v; }
  for (const f of SALE_FIELDS) { const v = String(form.get(`sales.${f}`) ?? "").trim(); if (v) mapping.sales[f] = v; }
  const existing = await db.query.integrations.findFirst({ where: and(eq(schema.integrations.workspaceId, ctx.ws.id), eq(schema.integrations.kind, "google_sheets")) });
  const settings = { ...(existing?.settings ?? {}), mapping };
  await db
    .insert(schema.integrations)
    .values({ workspaceId: ctx.ws.id, kind: "google_sheets", settings })
    .onConflictDoUpdate({ target: [schema.integrations.workspaceId, schema.integrations.kind], set: { settings } });
  revalidatePath("/settings");
  return { ok: true };
}

export async function addExpense(form: FormData): Promise<Result> {
  const ctx = await actionCtx();
  const date = String(form.get("date") ?? "");
  const amount = Number(String(form.get("amount") ?? "").replace(/\s/g, "").replace(",", "."));
  const category = String(form.get("category") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(amount) || amount <= 0 || !category) return { ok: false, error: "Date, category and a positive amount are required." };
  await db.insert(schema.expenses).values({ workspaceId: ctx.ws.id, date, category, amount, note: String(form.get("note") ?? "") || null });
  await audit(ctx, "expense.added", { date, category, amount });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteExpense(id: number): Promise<Result> {
  const ctx = await actionCtx();
  await db.delete(schema.expenses).where(and(eq(schema.expenses.id, id), eq(schema.expenses.workspaceId, ctx.ws.id)));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function generateReport(period: "day" | "week" | "month" | "custom", from: string, to: string): Promise<Result<{ id: number }>> {
  const ctx = await actionCtx();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return { ok: false, error: "Bad dates" };
  const facts = await buildFacts(ctx.ws.id, from, to);
  let ai: Record<string, unknown> | null = null;
  let aiError: string | null = null;
  if (isConfigured("llm")) {
    try {
      ai = (await runReport(facts, period, await getLang())) as unknown as Record<string, unknown>;
    } catch (e) {
      aiError = errMsg(e);
    }
  } else {
    aiError = "AI is not connected (ANTHROPIC_API_KEY): report contains facts only.";
  }
  const [row] = await db
    .insert(schema.reports)
    .values({ workspaceId: ctx.ws.id, period, from, to, facts: facts as unknown as Record<string, unknown>, ai: ai ?? (aiError ? { error: aiError } : null) })
    .returning({ id: schema.reports.id });
  revalidatePath("/reports");
  return { ok: true, data: { id: row.id } };
}

export async function exportReportToSheets(reportId: number): Promise<Result> {
  const ctx = await actionCtx();
  if (ctx.ws.mode === "demo") return { ok: false, error: "DEMO: export of mock data to your real spreadsheet is disabled." };
  if (!isConfigured("google_sheets")) return { ok: false, error: "Google Sheets is not connected." };
  const r = await db.query.reports.findFirst({ where: and(eq(schema.reports.id, reportId), eq(schema.reports.workspaceId, ctx.ws.id)) });
  if (!r) return { ok: false, error: "Not found" };
  const f = r.facts as Awaited<ReturnType<typeof buildFacts>>;
  const rows: (string | number | null)[][] = [
    ["Period", `${r.from} — ${r.to}`],
    ...Object.entries(f.kpis).map(([k, v]) => [k, v as number | null]),
    [],
    ["Campaign", "Spend", "Leads", "CPL", "CTR"],
    ...f.campaigns.map((c) => [c.name, c.spend, c.leads, c.cpl, c.ctr]),
    [],
    ["Sales by campaign", "Sales", "Revenue", "ROAS"],
    ...f.salesByCampaign.map((s) => [s.campaign, s.sales, s.revenue, s.roas]),
  ];
  try {
    await exportToSheet(`Qanysh report ${r.period} ${r.from}—${r.to}`, rows);
    await audit(ctx, "report.exported", { reportId });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function importFigmaLogo(nodeId: string): Promise<Result> {
  const ctx = await actionCtx();
  if (!isConfigured("figma")) return { ok: false, error: "Figma is not connected (FIGMA_TOKEN, FIGMA_BRAND_FILE_KEY)." };
  try {
    const png = await exportNodePng(nodeId);
    const [a] = await db
      .insert(schema.assets)
      .values({ workspaceId: ctx.ws.id, kind: "logo", name: `Figma ${nodeId}`, mime: "image/png", data: png, source: "figma", consentConfirmed: true })
      .returning({ id: schema.assets.id });
    const kit = await db.query.brandKits.findFirst({ where: eq(schema.brandKits.workspaceId, ctx.ws.id) });
    if (kit) await db.update(schema.brandKits).set({ logoAssetId: a.id }).where(eq(schema.brandKits.id, kit.id));
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}
