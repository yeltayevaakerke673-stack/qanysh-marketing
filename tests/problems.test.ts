import { test } from "node:test";
import assert from "node:assert/strict";
import { findProblems, type ProblemInput } from "../src/lib/problems.ts";

const z = { spend: 0, impressions: 0, clicks: 0, leads: 0 };
const base = (over: Partial<ProblemInput> = {}): ProblemInput => ({
  today: "2026-12-18",
  ads: { cur: { spend: 100, impressions: 20000, clicks: 300, leads: 20 }, prev: { spend: 100, impressions: 20000, clicks: 300, leads: 20 } },
  lastDaysSpend: [15, 14],
  activeCampaigns: 2,
  adRows: [
    { name: "A", active: true, verdict: "keep", cur: { spend: 50, impressions: 10000, clicks: 150, leads: 10 }, prev: { spend: 50, impressions: 10000, clicks: 150, leads: 10 } },
    { name: "B", active: true, verdict: "keep", cur: { spend: 30, impressions: 6000, clicks: 90, leads: 6 }, prev: { spend: 30, impressions: 6000, clicks: 90, leads: 6 } },
    { name: "C", active: true, verdict: "keep", cur: { spend: 20, impressions: 4000, clicks: 60, leads: 4 }, prev: z },
  ],
  sheet: { cur: { leads: 80, sales: 10 }, prev: { leads: 80, sales: 10 }, lastFilledDate: "2026-12-17", leads7: 18 },
  syncErrors: [],
  notConnected: [],
  money: (v) => (v == null ? "—" : `$${v.toFixed(0)}`),
  ...over,
});
const ids = (i: ProblemInput) => findProblems(i).map((p) => p.id);

test("healthy data gives no problems", () => {
  assert.deepEqual(ids(base()), []);
});

test("no data never produces numeric problems", () => {
  assert.deepEqual(ids(base({ ads: null, lastDaysSpend: [], adRows: [], sheet: null, notConnected: ["meta_ads"] })), ["nc_meta_ads"]);
});

test("CPL growth and fewer leads", () => {
  const r = ids(base({ ads: { cur: { spend: 100, impressions: 20000, clicks: 300, leads: 10 }, prev: { spend: 100, impressions: 20000, clicks: 300, leads: 20 } } }));
  assert.ok(r.includes("cpl_up"));
  assert.ok(r.includes("leads_down"));
});

test("zero spend with active campaigns is critical and first", () => {
  const p = findProblems(base({ lastDaysSpend: [0, 0] }));
  assert.equal(p[0].id, "no_spend");
  assert.equal(p[0].severity, "critical");
});

test("ads to pause, fatigue, scale", () => {
  const r = ids(base({
    adRows: [
      { name: "Bad", active: true, verdict: "pause", cur: { spend: 40, impressions: 5000, clicks: 20, leads: 0 }, prev: z },
      { name: "Tired", active: true, verdict: "keep", cur: { spend: 30, impressions: 5000, clicks: 25, leads: 5 }, prev: { spend: 30, impressions: 5000, clicks: 60, leads: 6 } },
      { name: "Star", active: true, verdict: "scale", cur: { spend: 30, impressions: 8000, clicks: 200, leads: 9 }, prev: z },
    ],
  }));
  assert.ok(r.includes("ads_pause") && r.includes("fatigue") && r.includes("ads_scale"));
});

test("stale sheet, conversion drop, lead gap", () => {
  const r = ids(base({ sheet: { cur: { leads: 80, sales: 4 }, prev: { leads: 80, sales: 10 }, lastFilledDate: "2026-12-14", leads7: 8 } }));
  assert.ok(r.includes("sheet_stale") && r.includes("conversion_down") && r.includes("lead_gap"));
});
