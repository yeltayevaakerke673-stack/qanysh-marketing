import { NextResponse, type NextRequest } from "next/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { env } from "@/lib/env";
import { createSessionCookie } from "@/lib/auth";
import { db, schema } from "@/db";

const googleJwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export async function GET(req: NextRequest) {
  const fail = (code: string) => NextResponse.redirect(new URL(`/login?error=${code}`, env.appUrl));
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const expected = req.cookies.get("qoa_oauth_state")?.value;
  if (!code || !state || !expected || state !== expected) return fail("state");
  if (!env.google.clientId || !env.google.clientSecret) return fail("google_not_configured");

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.google.clientId,
      client_secret: env.google.clientSecret,
      redirect_uri: `${env.appUrl}/api/auth/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return fail("token");
  const { id_token } = (await tokenRes.json()) as { id_token?: string };
  if (!id_token) return fail("token");

  let email: string, name: string | undefined;
  try {
    const { payload } = await jwtVerify(id_token, googleJwks, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: env.google.clientId,
    });
    if (payload.email_verified !== true || typeof payload.email !== "string") return fail("email");
    email = payload.email.toLowerCase();
    name = typeof payload.name === "string" ? payload.name : undefined;
  } catch {
    return fail("token");
  }

  if (!env.allowedEmails.includes(email)) return fail("not_allowed");

  const existing = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (existing) {
    await db.update(schema.users).set({ lastLoginAt: new Date(), name }).where(eq(schema.users.id, existing.id));
  } else {
    // First allowed email becomes owner; others are editors.
    const any = await db.query.users.findFirst();
    await db.insert(schema.users).values({ email, name, role: any ? "editor" : "owner", lastLoginAt: new Date() });
  }

  await createSessionCookie({ email, name, mode: "live", demoOnly: false });
  const res = NextResponse.redirect(new URL("/", env.appUrl));
  res.cookies.delete("qoa_oauth_state");
  return res;
}
