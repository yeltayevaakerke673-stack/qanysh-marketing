import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { actionCtx } from "@/lib/workspace";
import { db, schema } from "@/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx;
  try { ctx = await actionCtx(); } catch { return new NextResponse("Unauthorized", { status: 401 }); }
  const { id } = await params;
  const a = await db.query.assets.findFirst({ where: and(eq(schema.assets.id, Number(id)), eq(schema.assets.workspaceId, ctx.ws.id)) });
  if (!a) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(a.data), { headers: { "Content-Type": a.mime, "Cache-Control": "private, max-age=3600" } });
}
