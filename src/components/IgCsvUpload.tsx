"use client";
import { ActionForm } from "@/components/forms";
import { importIgCsv } from "@/app/actions/instagram";

export function IgCsvUpload({ submit, hint }: { submit: string; hint: string }) {
  return (
    <ActionForm action={importIgCsv} submit={submit} className="flex flex-wrap items-center gap-2">
      <input type="file" name="file" accept=".csv,text/csv" required className="text-sm" />
      <span className="w-full text-xs text-slate-500">{hint}</span>
    </ActionForm>
  );
}
