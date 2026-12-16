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
