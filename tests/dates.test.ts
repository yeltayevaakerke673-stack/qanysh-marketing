import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, daysBetween, parseRange, previousRange, eachDay, todayIn } from "../src/lib/dates.ts";

test("date helpers", () => {
  assert.equal(addDays("2026-02-28", 1), "2026-03-01");
  assert.equal(daysBetween("2026-01-01", "2026-01-07"), 7);
  assert.deepEqual(eachDay("2026-01-30", "2026-02-02"), ["2026-01-30", "2026-01-31", "2026-02-01", "2026-02-02"]);
  assert.deepEqual(previousRange({ key: "week", from: "2026-01-08", to: "2026-01-14" }), { from: "2026-01-01", to: "2026-01-07" });
});

test("Almaty day boundary", () => {
  // 20:00 UTC = 01:00 next day in Almaty (UTC+5)
  assert.equal(todayIn("Asia/Almaty", new Date("2026-03-10T20:00:00Z")), "2026-03-11");
});

test("parseRange validates custom ranges", () => {
  assert.deepEqual(parseRange({ range: "custom", from: "2026-01-01", to: "2026-01-31" }), { key: "custom", from: "2026-01-01", to: "2026-01-31" });
  assert.equal(parseRange({ range: "custom", from: "2026-02-01", to: "2026-01-01" }).key, "month");
  assert.equal(parseRange({ range: "custom", from: "x'; drop", to: "2026-01-01" }).key, "month");
});
