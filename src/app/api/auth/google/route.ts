import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { env } from "@/lib/env";

export async function GET() {
  if (!env.google.clientId || !env.google.clientSecret) {
    return NextResponse.redirect(new URL("/login?error=google_not_configured", env.appUrl));
  }
  const state = randomBytes(24).toString("base64url");
  const params = new URLSearchParams({
    client_id: env.google.clientId,
    redirect_uri: `${env.appUrl}/api/auth/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  const res = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  res.cookies.set("qoa_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}
