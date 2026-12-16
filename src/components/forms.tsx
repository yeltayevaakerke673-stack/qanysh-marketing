"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";

type R<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };

/** Button that runs a server action and shows its result. */
export function ActionButton({
  action, label, className, disabled, title, confirmText,
}: { action: () => Promise<R>; label: string; className?: string; disabled?: boolean; title?: string; confirmText?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        className={className ?? "btn-secondary"}
        disabled={pending || disabled}
        title={title}
        onClick={() => {
          if (confirmText && !window.confirm(confirmText)) return;
          start(async () => {
            const r = await action();
            setMsg(r.ok ? "✓" : r.error);
            if (r.ok) router.refresh();
          });
        }}
      >
        {pending ? "…" : label}
      </button>
      {msg && <span className={clsx("text-xs", msg === "✓" ? "text-emerald-600" : "text-rose-600")}>{msg}</span>}
    </span>
  );
}

/** Form that posts FormData to a server action. */
export function ActionForm({
  action, children, submit, className, onDone, resetOnSuccess = true,
}: {
  action: (fd: FormData) => Promise<R>;
  children: React.ReactNode;
  submit: string;
  className?: string;
  onDone?: "refresh" | ((data: unknown) => string | void);
  resetOnSuccess?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className={className ?? "space-y-2"}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        start(async () => {
          const r = await action(fd);
          if (!r.ok) { setMsg(r.error); return; }
          setMsg("✓");
          if (resetOnSuccess) form.reset();
          if (typeof onDone === "function") {
            const next = onDone(r.data);
            if (next) { router.push(next); return; }
          }
          router.refresh();
        });
      }}
    >
      {children}
      <div className="flex items-center gap-2">
        <button className="btn-primary" disabled={pending}>{pending ? "…" : submit}</button>
        {msg && <span className={clsx("text-xs", msg === "✓" ? "text-emerald-600" : "text-rose-600")}>{msg}</span>}
      </div>
    </form>
  );
}
