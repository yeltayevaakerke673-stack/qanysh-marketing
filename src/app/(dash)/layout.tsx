import { Sidebar } from "@/components/Sidebar";
import { LangSwitch } from "@/components/LangSwitch";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const { t, lang } = await getT();
  const items = [
    { href: "/", label: t.nav.overview, icon: "◎" },
    { href: "/problems", label: lang === "ru" ? "Проблемы" : "Проблемалар", icon: "🚨" },
    { href: "/target", label: t.nav.target, icon: "🎯" },
    { href: "/creative", label: t.nav.creative, icon: "🎨" },
    { href: "/instagram", label: t.nav.instagram, icon: "📊" },
    { href: "/content-plan", label: lang === "ru" ? "Контент-план" : "Контент-план", icon: "🗓" },
    { href: "/threads", label: lang === "ru" ? "Threads" : "Тредс", icon: "🧵" },
    { href: "/pr", label: lang === "ru" ? "PR" : "PR бөлімі", icon: "📣" },
    { href: "/ideas", label: lang === "ru" ? "Идеи" : "Идеялар", icon: "💡" },
    { href: "/progress", label: t.nav.progress, icon: "📈" },
    { href: "/sales", label: t.nav.sales, icon: "💰" },
    { href: "/reports", label: t.nav.reports, icon: "🧾" },
    { href: "/settings", label: t.nav.settings, icon: "⚙" },
  ];
  const demo = session.mode === "demo";
  return (
    <div className="min-h-screen">
      <Sidebar items={items} brand={t.appName} />
      <div className="lg:pl-64">
        {demo && (
          <div className="sticky top-0 z-20 bg-amber-400 px-4 py-1.5 text-center text-xs font-bold text-amber-950">
            ⚠ {t.mode.demoBanner}
          </div>
        )}
        <header className="flex flex-wrap items-center justify-end gap-2 border-b border-slate-200 bg-white px-4 py-2.5 pl-14 lg:pl-4">
          <form action="/api/auth/mode" method="post" className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-bold">
            <button name="mode" value="live" disabled={session.demoOnly} title={session.demoOnly ? t.mode.switchToLive : undefined}
              className={`rounded-md px-2 py-1 ${!demo ? "bg-emerald-600 text-white" : "text-slate-500"} disabled:opacity-40`}>
              {t.mode.live}
            </button>
            <button name="mode" value="demo" className={`rounded-md px-2 py-1 ${demo ? "bg-amber-400 text-amber-950" : "text-slate-500"}`}>
              {t.mode.demo}
            </button>
          </form>
          <LangSwitch lang={lang} />
          <span className="hidden text-xs text-slate-500 sm:inline">{session.email}</span>
          <form action="/api/auth/logout" method="post">
            <button className="btn-secondary py-1 text-xs">{t.common.logout}</button>
          </form>
        </header>
        <main className="mx-auto max-w-7xl p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
