import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { NotConfiguredError } from "./env";

export const errMsg = (e: unknown) =>
  e instanceof NotConfiguredError ? `Not configured: ${e.missing.join(", ")}` : e instanceof Error ? e.message : String(e);

/** Records a sync run (start, finish, rows, error) so the UI can show the last sync time. */
export async function runSync(wsId: number, kind: string, fn: () => Promise<number>) {
  const [run] = await db.insert(schema.syncRuns).values({ workspaceId: wsId, kind }).returning();
  try {
    const rows = await fn();
    await db.update(schema.syncRuns).set({ status: "ok", rows, finishedAt: new Date() }).where(eq(schema.syncRuns.id, run.id));
    await db
      .insert(schema.integrations)
      .values({ workspaceId: wsId, kind: kind as "meta_ads", lastSyncedAt: new Date(), lastError: null })
      .onConflictDoUpdate({ target: [schema.integrations.workspaceId, schema.integrations.kind], set: { lastSyncedAt: new Date(), lastError: null } });
    return rows;
  } catch (e) {
    const msg = errMsg(e).slice(0, 500);
    await db.update(schema.syncRuns).set({ status: "error", message: msg, finishedAt: new Date() }).where(eq(schema.syncRuns.id, run.id));
    await db
      .insert(schema.integrations)
      .values({ workspaceId: wsId, kind: kind as "meta_ads", lastError: msg })
      .onConflictDoUpdate({ target: [schema.integrations.workspaceId, schema.integrations.kind], set: { lastError: msg } });
    throw e;
  }
}
