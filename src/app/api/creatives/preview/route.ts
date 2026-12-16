import { NextResponse, type NextRequest } from "next/server";
import { actionCtx } from "@/lib/workspace";
import { renderConfig } from "@/lib/creative/service";
import { parseConfig } from "@/lib/creative/validate";

export const runtime = "nodejs";

/** Live preview for the editor: renders an unsaved config. */
export async function POST(req: NextRequest) {
  let ctx;
  try { ctx = await actionCtx(); } catch { return new NextResponse("Unauthorized", { status: 401 }); }
  const parsed = parseConfig(await req.json());
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { png, warnings } = await renderConfig(ctx.ws.id, parsed.config);
  return new NextResponse(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store", "X-Render-Warnings": encodeURIComponent(JSON.stringify(warnings)) },
  });
}
