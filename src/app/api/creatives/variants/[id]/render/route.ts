import { NextResponse, type NextRequest } from "next/server";
import { actionCtx } from "@/lib/workspace";
import { getVariant, renderConfig } from "@/lib/creative/service";
import { toJpeg } from "@/lib/creative/render";
import type { CompositionConfig } from "@/lib/creative/types";

export const runtime = "nodejs";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let ctx;
  try { ctx = await actionCtx(); } catch { return new NextResponse("Unauthorized", { status: 401 }); }
  const { id } = await params;
  const row = await getVariant(ctx.ws.id, Number(id));
  if (!row) return new NextResponse("Not found", { status: 404 });
  const { png, warnings } = await renderConfig(ctx.ws.id, row.v.config as unknown as CompositionConfig);
  const jpg = req.nextUrl.searchParams.get("fmt") === "jpg";
  const body = jpg ? await toJpeg(png) : png;
  const name = `TZ${row.c.number}_${row.v.format}_v${row.v.version}.${jpg ? "jpg" : "png"}`;
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": jpg ? "image/jpeg" : "image/png",
      "Cache-Control": "private, no-store",
      "X-Render-Warnings": encodeURIComponent(JSON.stringify(warnings)),
      ...(req.nextUrl.searchParams.get("download") ? { "Content-Disposition": `attachment; filename="${name}"` } : {}),
    },
  });
}
