import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireSession, requireSessionOrThrow, type Session } from "./auth";

export async function getWorkspaceByMode(mode: "demo" | "live") {
  const found = await db.query.workspaces.findFirst({ where: eq(schema.workspaces.mode, mode) });
  if (found) return found;
  const [created] = await db.insert(schema.workspaces).values({ mode }).onConflictDoNothing().returning();
  return created ?? (await db.query.workspaces.findFirst({ where: eq(schema.workspaces.mode, mode) }))!;
}

export type Ctx = { session: Session; ws: typeof schema.workspaces.$inferSelect };

/** Page context: session + active workspace. */
export async function pageCtx(): Promise<Ctx> {
  const session = await requireSession();
  const ws = await getWorkspaceByMode(session.mode);
  return { session, ws };
}

/** Server action / route context. */
export async function actionCtx(): Promise<Ctx> {
  const session = await requireSessionOrThrow();
  const ws = await getWorkspaceByMode(session.mode);
  return { session, ws };
}

export async function audit(ctx: Ctx, event: string, detail?: Record<string, unknown>) {
  await db.insert(schema.auditLog).values({
    workspaceId: ctx.ws.id,
    actor: ctx.session.email,
    event,
    detail: detail ?? null,
  });
}
