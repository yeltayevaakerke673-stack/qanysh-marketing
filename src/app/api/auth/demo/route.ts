import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { createSessionCookie } from "@/lib/auth";

/** Demo login: only when ALLOW_DEMO_LOGIN=true. The session can only ever see the demo workspace. */
export async function POST() {
  if (!env.allowDemoLogin) return NextResponse.json({ error: "demo login disabled" }, { status: 403 });
  await createSessionCookie({ email: "demo@local", name: "Demo", mode: "demo", demoOnly: true });
  return NextResponse.redirect(new URL("/", env.appUrl), 303);
}
