import { test } from "node:test";
import assert from "node:assert/strict";
import { parseContentPlan, planSummary, planDate } from "../src/lib/content-plan";

const ROWS = [
  ["Ай таңдаңыз:", "Желтоқсан 2026"],
  ["Дата", "Каналы", "Статус", "Референс", "Локация", "Коммент (ішкі)", "Ай"],
  ["13.11.2026", "Сьемка", "Жасалды", "", "Коворкинг", "Асылжан", "Қараша 2026"],
  ["14.11.2026", "Пост", "Жасалмады", "https://canva.link/a (x)\n\nhttps://www.instagram.com/p/b/", "", "Пост", "Қараша 2026"],
  ["15.11.2026", "Рилс", "", "", "", "Тренд", "Қараша 2026"],
  ["", "", "", "", "", "", ""],
];

test("parses content plan tab", () => {
  const r = parseContentPlan(ROWS);
  assert.ok(r.ok);
  assert.equal(r.selectedMonth, "Желтоқсан 2026");
  assert.equal(r.rows.length, 3);
  assert.equal(r.rows[0].date, "2026-11-13");
  assert.equal(r.rows[0].location, "Коворкинг");
  assert.deepEqual(r.rows[1].references, ["https://canva.link/a", "https://www.instagram.com/p/b/"]);
  assert.equal(r.rows[1].status, "not_done");
  assert.equal(r.rows[2].status, "open");
  const s = planSummary(r.rows);
  assert.equal(s.done, 1);
  assert.equal(s.notDone, 1);
  assert.equal(s.open, 1);
});

test("tab without location column and bad header", () => {
  const r = parseContentPlan([["Дата", "Каналы", "Статус", "Референс", "Коммент (ішкі)", "Ай"], ["01.12.2026", "Пост", "Жасалды", "", "x", "Желтоқсан 2026"]]);
  assert.equal(r.rows[0].location, "");
  assert.equal(r.rows[0].comment, "x");
  assert.equal(parseContentPlan([["a", "b"]]).ok, false);
  assert.equal(planDate("31.13.2026"), null);
});
