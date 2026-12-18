import "server-only";
import { env } from "@/lib/env";
import { parseCsv } from "@/lib/csv";
import { parseContentPlan, type PlanRow } from "@/lib/content-plan";

export type PlanTab = { name: string; gid: string; url: string; rows: PlanRow[]; selectedMonth: string | null; error: string | null };

/** Reads content plan tabs from the link-shared sheet. Cached for 5 minutes, so edits in Sheets show up shortly. */
export async function loadContentPlan(): Promise<PlanTab[]> {
  const id = env.google.sheetId;
  return Promise.all(
    env.contentPlanTabs.map(async ({ name, gid }) => {
      const url = id ? `https://docs.google.com/spreadsheets/d/${id}/edit#gid=${gid}` : "";
      if (!id) return { name, gid, url, rows: [], selectedMonth: null, error: "GOOGLE_SHEETS_SPREADSHEET_ID" };
      try {
        const res = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`, { next: { revalidate: 300 }, redirect: "follow" });
        const text = await res.text();
        if (!res.ok || text.trimStart().startsWith("<")) throw new Error("Sheet tab is not readable by link");
        const p = parseContentPlan(parseCsv(text));
        if (!p.ok) throw new Error("Header row «Дата | Каналы | Статус …» not found");
        return { name, gid, url, rows: p.rows, selectedMonth: p.selectedMonth, error: null };
      } catch (e) {
        return { name, gid, url, rows: [], selectedMonth: null, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
}
