import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { createSessionCookie } from "@/lib/auth";

const h = (s: string) => createHash("sha256").update(s).digest();

/** Owner login with ACCESS_PASSWORD. Full access (demo and live). */
export async function POST(req: Request) {
  if (!env.accessPassword) return NextResponse.json({ error: "password login disabled" }, { status: 403 });
  const form = await req.formData();
  const given = String(form.get("password") ?? "");
  const ok = timingSafeEqual(h(given), h(env.accessPassword));
  if (!ok) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return NextResponse.redirect(new URL("/login?error=bad_password", env.appUrl), 303);
  }
  await createSessionCookie({ email: "owner", name: "Akerke", mode: "demo", demoOnly: false });
  return NextResponse.redirect(new URL("/", env.appUrl), 303);
}
