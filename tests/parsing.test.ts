import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSheetDate, parseAmount } from "../src/lib/integrations/sheets.ts";
import { usernameFromUrl } from "../src/lib/integrations/instagram.ts";
import { sanitizeText } from "../src/lib/creative/render.tsx";

test("sheet dates are read in Almaty time", () => {
  assert.equal(parseSheetDate("05.03.2026 10:30")?.toISOString(), "2026-03-05T05:30:00.000Z");
  assert.equal(parseSheetDate("2026-03-05")?.toISOString(), "2026-03-05T07:00:00.000Z");
  assert.equal(parseSheetDate("вчера"), null);
});

test("amounts", () => {
  assert.equal(parseAmount("45 000 ₸"), 45000);
  assert.equal(parseAmount("1234,50"), 1234.5);
  assert.equal(parseAmount("1,234.50"), 1234.5);
  assert.equal(parseAmount("нет"), null);
  assert.equal(parseAmount(""), null);
});

test("instagram usernames", () => {
  assert.equal(usernameFromUrl("https://www.instagram.com/Qanysh.Academy/?hl=ru"), "qanysh.academy");
  assert.equal(usernameFromUrl("@some_school"), "some_school");
  assert.equal(usernameFromUrl("https://instagram.com/p/ABC123/"), null);
  assert.equal(usernameFromUrl("not a url!"), null);
});

test("creative text keeps Kazakh/Russian, strips emoji", () => {
  const r = sanitizeText("Олимпиада 🏆 әғқңөұүһі №90");
  assert.equal(r.text, "Олимпиада әғқңөұүһі №90");
  assert.deepEqual(r.removed, ["🏆"]);
});

import { sheetDayToIso, monthLabelToIso, parseDailyRows, toWorkspaceCurrency, parseAdsSheet, parseLocaleNumber } from "../src/lib/integrations/sheet-daily.ts";
import { parseCsv } from "../src/lib/csv.ts";

test("sheet day without year never lands in the future", () => {
  assert.equal(sheetDayToIso("14.11", "2026-12-16"), "2026-11-14");
  assert.equal(sheetDayToIso("20.12", "2026-12-16"), "2025-12-20");
  assert.equal(sheetDayToIso("31.13", "2026-12-16"), null);
});

test("month labels", () => {
  assert.equal(monthLabelToIso("Қараша 2026"), "2026-11");
  assert.equal(monthLabelToIso("Желтоқсан 2026"), "2026-12");
  assert.equal(monthLabelToIso("Ноябрь 2026"), "2026-11");
  assert.equal(monthLabelToIso("Май 2027"), "2027-05");
});

test("daily totals: qualified = leads minus not-target columns", () => {
  const rows = parseCsv('Дата,Лид в CRM,Таргет,Успешно,Не целевой,Спам,Дубль\n15.11,14,7,,4,,\n16.11,8,2,3,1,1,\nИтого,22,9,3,5,1,0\n');
  const d = parseDailyRows(rows, "2026-12-16");
  assert.equal(d.length, 2);
  assert.deepEqual(d[0], { date: "2026-11-15", leads: 14, adLeads: 7, qualified: 10, sales: 0 });
  assert.deepEqual(d[1], { date: "2026-11-16", leads: 8, adLeads: 2, qualified: 6, sales: 3 });
});

test("sheet currency conversion needs an explicit rate", () => {
  assert.equal(toWorkspaceCurrency(46000, "KZT", "USD", 460), 100);
  assert.throws(() => toWorkspaceCurrency(46000, "KZT", "USD", undefined));
});

test("locale numbers from the ads tab", () => {
  assert.equal(parseLocaleNumber("$1 242"), 1242);
  assert.equal(parseLocaleNumber("₸4 664,89"), 4664.89);
  assert.equal(parseLocaleNumber(" "), null);
});

test("ads tab: only the chosen project's block, skips month total and future days", () => {
  const csv = [
    ["Канал: Астана", "WhatsApp", "", "Ай:", "Желтоқсан 2026"],
    ["DATA", " ", "1 декабря", "2 декабря", "17 декабря"],
    ["Бюджет (доллар)", "$417", "$230,09", "$187,12", "$5"],
    ["Бюджет (тенге) 1$=460тг", "₸191 916", "₸105 841", "₸86 075", "₸2 300"],
    ["Показ", "45 987", "25 414", "20 573", "100"],
    ["Клики (кол-во)", "689", "352", "337", "1"],
    ["Количество лида", "67", "38", "29", "0"],
    ["Количество лида Факт", "0", "", "", ""],
    ["", "", "", "", ""],
    ["NIS Online", "", "", "", ""],
    ["DATA", " ", "1 декабря", "2 декабря", "17 декабря"],
    ["Бюджет (тенге) 1$=460тг", "₸9", "₸999", "₸0", ""],
  ].map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
  const d = parseAdsSheet(parseCsv(csv), "Астана", "KZT", "2026-12-16");
  assert.deepEqual(d, [
    { date: "2026-12-01", spend: 105841, impressions: 25414, clicks: 352, leads: 38 },
    { date: "2026-12-02", spend: 86075, impressions: 20573, clicks: 337, leads: 29 },
  ]);
  assert.equal(parseAdsSheet(parseCsv(csv), "Астана", "USD", "2026-12-16")[0].spend, 230.09);
});
