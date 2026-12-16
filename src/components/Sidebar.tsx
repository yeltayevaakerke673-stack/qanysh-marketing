"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";

export type NavItem = { href: string; label: string; icon: string };

export function Sidebar({ items, brand }: { items: NavItem[]; brand: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <>
      <button
        className="fixed left-3 top-3 z-40 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm shadow lg:hidden"
        onClick={() => setOpen((o) => !o)}
        aria-label="menu"
      >
        ☰
      </button>
      <aside
        className={clsx(
          "fixed inset-y-0 left-0 z-30 w-64 border-r border-slate-200 bg-white px-3 py-5 transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="mb-6 px-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand-600">Qanysh Olympiad Academy</div>
          <div className="text-lg font-bold">{brand}</div>
        </div>
        <nav className="space-y-0.5">
          {items.map((it, i) => (
            <Link
              key={it.href}
              href={it.href}
              onClick={() => setOpen(false)}
              className={clsx(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium",
                isActive(it.href) ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-50",
              )}
            >
              <span className="w-5 text-center text-xs text-slate-400">{i + 1}</span>
              <span aria-hidden>{it.icon}</span>
              {it.label}
            </Link>
          ))}
        </nav>
      </aside>
    </>
  );
}
