import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { createSessionCookie, getSession } from "@/lib/auth";

/** Switch between demo and live workspaces. Demo-only sessions cannot switch to live. */
export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!s) return NextResponse.redirect(new URL("/login", env.appUrl), 303);
  const form = await req.formData();
  const mode = form.get("mode") === "live" ? "live" : "demo";
  if (mode === "live" && s.demoOnly) return NextResponse.redirect(new URL("/login?error=live_needs_login", env.appUrl), 303);
  await createSessionCookie({ ...s, mode });
  let back = "/";
  try {
    const ref = new URL(req.headers.get("referer") ?? "/", env.appUrl);
    if (ref.origin === new URL(env.appUrl).origin) back = ref.pathname + ref.search;
  } catch {}
  return NextResponse.redirect(new URL(back, env.appUrl), 303);
}
