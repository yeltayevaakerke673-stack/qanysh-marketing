import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { env } from "@/lib/env";

const errors: Record<string, string> = {
  google_not_configured: "Google OAuth кілттері (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) берілмеген.",
  not_allowed: "Бұл email ALLOWED_EMAILS тізімінде жоқ.",
  state: "Қауіпсіздік тексерісі өтпеді, қайта көріңіз.",
  token: "Google жауабын тексеру сәтсіз аяқталды.",
  email: "Google email расталмаған.",
  live_needs_login: "Нақты деректерді көру үшін құпиясөзбен немесе Google арқылы кіріңіз.",
  bad_password: "Құпиясөз қате.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  if (s && sp.error !== "live_needs_login") redirect("/");
  const { t } = await getT();
  const googleReady = Boolean(env.google.clientId && env.google.clientSecret);
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="card w-full max-w-sm space-y-4 p-6">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-brand-600">Qanysh Olympiad Academy</div>
          <h1 className="h1 mt-1">{t.login.title}</h1>
        </div>
        {sp.error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{errors[sp.error] ?? sp.error}</p>}
        {env.accessPassword && (
          <form action="/api/auth/password" method="post" className="space-y-2">
            <label className="label" htmlFor="pw">{t.login.password}</label>
            <input id="pw" name="password" type="password" autoComplete="current-password" required className="input" />
            <button className="btn-primary w-full justify-center py-2">{t.login.passwordLogin}</button>
          </form>
        )}
        {googleReady ? (
          <a href="/api/auth/google" className="btn-primary w-full justify-center py-2">
            {t.login.google}
          </a>
        ) : env.accessPassword ? null : (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            {t.common.notConnected}: Google OAuth (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ALLOWED_EMAILS).
          </p>
        )}
        {env.allowDemoLogin && (
          <form action="/api/auth/demo" method="post" className="space-y-1">
            <button className="btn-secondary w-full justify-center py-2">{t.login.demo}</button>
            <p className="text-xs text-slate-500">{t.login.demoNote}</p>
          </form>
        )}
      </div>
    </main>
  );
}
