import { timingSafeEqual } from "node:crypto";
import { env, isConfigured } from "@/lib/env";
import { getWorkspaceByMode } from "@/lib/workspace";
import { runSync, errMsg } from "@/lib/sync";
import { syncMeta } from "@/lib/integrations/meta";
import { syncSheets } from "@/lib/integrations/sheets";
import { syncSheetDaily } from "@/lib/integrations/sheet-daily";

export const dynamic = "force-dynamic";

function authorized(req: Request) {
  if (!env.cronSecret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${env.cronSecret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Scheduled read-only sync of the LIVE workspace. Never changes ads, budgets or statuses. */
export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const ws = await getWorkspaceByMode("live");
  const out: Record<string, string> = {};
  if (isConfigured("meta_ads")) {
    try { out.meta_ads = `ok: ${await runSync(ws.id, "meta_ads", async () => (await syncMeta(ws.id)).rows)} rows`; } catch (e) { out.meta_ads = `error: ${errMsg(e)}`; }
  } else out.meta_ads = "not configured";
  if (isConfigured("google_sheets")) {
    try { out.google_sheets = `ok: ${await runSync(ws.id, "google_sheets", async () => { const r = await syncSheets(ws.id); return r.leads + r.sales; })} rows`; } catch (e) { out.google_sheets = `error: ${errMsg(e)}`; }
  } else out.google_sheets = "not configured";
  if (isConfigured("sheet_daily")) {
    try { out.sheet_daily = `ok: ${await runSync(ws.id, "sheet_daily", async () => { const r = await syncSheetDaily(ws.id); return r.days + r.months; })} rows`; } catch (e) { out.sheet_daily = `error: ${errMsg(e)}`; }
  } else out.sheet_daily = "not configured";
  return Response.json(out);
}
