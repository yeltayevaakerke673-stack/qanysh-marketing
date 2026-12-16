import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { env } from "./env";

export const SESSION_COOKIE = "qoa_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export type Session = {
  email: string;
  name?: string;
  /** Which workspace is shown. */
  mode: "demo" | "live";
  /** Demo-only sessions (no Google login) can never see live data. */
  demoOnly: boolean;
};

function secretKey(): Uint8Array {
  const s = env.authSecret;
  if (!s || s.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET must be set (at least 32 characters) in production.");
    }
    // Development-only fallback so the demo can run before secrets exist.
    return new TextEncoder().encode("dev-only-insecure-secret-change-me-please-0000");
  }
  return new TextEncoder().encode(s);
}

export async function createSessionCookie(session: Session) {
  const token = await new SignJWT({ ...session })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey());
    const s = payload as unknown as Session;
    if (!s.email || (s.mode !== "demo" && s.mode !== "live")) return null;
    if (s.demoOnly && s.mode !== "demo") return null;
    return s;
  } catch {
    return null;
  }
}

/** For pages: redirect to /login when there is no session. */
export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** For server actions and API routes: throw instead of redirecting. */
export async function requireSessionOrThrow(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new Error("UNAUTHORIZED");
  return s;
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}
