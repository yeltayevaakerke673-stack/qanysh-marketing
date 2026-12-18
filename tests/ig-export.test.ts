import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIgExport, parseExportTime, engagementRate } from "../src/lib/ig-export";

const CSV = `\uFEFF"ID публикации","ID аккаунта","Имя пользователя аккаунта","Название аккаунта","Описание","Длительность (с.)","Время публикации","Постоянная ссылка","Тип публикации","Комментарий к данным","Дата","Просмотры","Охват","Отметки ""Нравится""","Репосты","Подписки","Комментарии","Сохранения"
"111","9","acc.one","Acc","Текст, с запятой
и переносом","0","12/17/2026 20:07","https://www.instagram.com/p/x/","Reels в Instagram","","За всё время","5312","2261","95","84","22","2","2"
"222","9","acc.one","Acc","","0","07/01/2026 10:00","","Изображение в Instagram","","За всё время","","","","","","",""
`;

test("parses Russian Meta Business Suite export", () => {
  const r = parseIgExport(CSV);
  assert.equal(r.missingColumns.length, 0);
  assert.equal(r.rows.length, 2);
  const a = r.rows[0];
  assert.equal(a.postId, "111");
  assert.equal(a.caption, "Текст, с запятой\nи переносом");
  assert.equal(a.views, 5312);
  assert.equal(a.reach, 2261);
  assert.equal(a.likes, 95);
  assert.equal(a.shares, 84);
  assert.equal(a.follows, 22);
  assert.equal(r.rows[1].reach, null);
});

test("export time is Pacific: PST in December, PDT in July", () => {
  assert.equal(parseExportTime("12/17/2026 20:07")!.toISOString(), "2026-12-18T04:07:00.000Z");
  assert.equal(parseExportTime("07/01/2026 10:00")!.toISOString(), "2026-07-01T17:00:00.000Z");
});

test("rejects file without required columns", () => {
  const r = parseIgExport("a,b\n1,2\n");
  assert.ok(r.missingColumns.length > 0);
  assert.equal(r.rows.length, 0);
});

test("engagement rate needs reach", () => {
  assert.equal(engagementRate({ reach: 0, likes: 1, comments: 0, shares: 0, saves: 0 }), null);
  assert.equal(engagementRate({ reach: 100, likes: 5, comments: 2, shares: 2, saves: 1 }), 10);
});
