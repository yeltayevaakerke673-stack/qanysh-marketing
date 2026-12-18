import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { isConfigured } from "@/lib/env";
import { runSync } from "@/lib/sync";
import { ensureFreshSheet } from "@/lib/integrations/sheet-daily";
import { syncMeta, syncAdHistory } from "@/lib/integrations/meta";

const META_FRESH_MS = 3 * 60 * 60 * 1000;

/**
 * Pulls Meta ads on page load when the last Meta sync is older than 3 hours (or never ran),
 * so the owner does not have to press «Синхрондау». Read-only; errors are recorded in sync_runs, never thrown.
 */
export async function ensureFreshMeta(ws: { id: number; mode: string }): Promise<void> {
  if (ws.mode !== "live" || !isConfigured("meta_ads")) return;
  const last = await db.query.syncRuns.findFirst({
    where: and(eq(schema.syncRuns.workspaceId, ws.id), eq(schema.syncRuns.kind, "meta_ads")),
    orderBy: desc(schema.syncRuns.startedAt),
  });
  if (last && Date.now() - last.startedAt.getTime() < META_FRESH_MS) return;
  try {
    await runSync(ws.id, "meta_ads", async () => (await syncMeta(ws.id)).rows);
  } catch {
    /* recorded in sync_runs; the page shows the error */
  }
}

const HISTORY_FRESH_MS = 24 * 60 * 60 * 1000;

/** All-time per-ad history (for «what worked before»), refreshed once a day. */
export async function ensureFreshHistory(ws: { id: number; mode: string }): Promise<void> {
  if (ws.mode !== "live" || !isConfigured("meta_ads")) return;
  const last = await db.query.syncRuns.findFirst({
    where: and(eq(schema.syncRuns.workspaceId, ws.id), eq(schema.syncRuns.kind, "meta_history")),
    orderBy: desc(schema.syncRuns.startedAt),
  });
  if (last && Date.now() - last.startedAt.getTime() < HISTORY_FRESH_MS) return;
  try {
    await runSync(ws.id, "meta_history", async () => (await syncAdHistory(ws.id)).rows);
  } catch {
    /* recorded in sync_runs; the page shows the error */
  }
}

/** Keeps every live data source fresh on page load. */
export async function ensureFresh(ws: { id: number; mode: string }): Promise<void> {
  await Promise.all([ensureFreshSheet(ws), ensureFreshMeta(ws)]);
}
