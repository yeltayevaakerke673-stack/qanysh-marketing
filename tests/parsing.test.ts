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

import { classifyAmoLead, toWorkspaceCurrency } from "../src/lib/integrations/amocrm.ts";

test("amoCRM lead classification", () => {
  const first = new Set([100]);
  assert.deepEqual(classifyAmoLead({ status_id: 142 }, first), { status: "won", qualified: true, contacted: true });
  assert.equal(classifyAmoLead({ status_id: 143, _embedded: { loss_reason: [{ name: "Не целевой" }] } }, first).qualified, false);
  assert.equal(classifyAmoLead({ status_id: 143, _embedded: { loss_reason: [{ name: "Дорого" }] } }, first).qualified, true);
  assert.equal(classifyAmoLead({ status_id: 100 }, first).status, "new");
  assert.equal(classifyAmoLead({ status_id: 200 }, first).qualified, true);
});

test("currency conversion never guesses a rate", () => {
  assert.equal(toWorkspaceCurrency(46000, "KZT", "KZT", undefined), 46000);
  assert.equal(toWorkspaceCurrency(46000, "KZT", "USD", 460), 100);
  assert.throws(() => toWorkspaceCurrency(46000, "KZT", "USD", undefined));
});
