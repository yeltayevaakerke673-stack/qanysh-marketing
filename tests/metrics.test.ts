import { test } from "node:test";
import assert from "node:assert/strict";
import { ctr, cpc, cpm, cpl, roas, ratio, leadsFromActions, budgetFromMeta, budgetToMeta, classifyAd } from "../src/lib/metrics.ts";

test("ratios return null on zero denominators (no invented numbers)", () => {
  assert.equal(ctr({ clicks: 5, impressions: 0 }), null);
  assert.equal(cpl(1000, 0), null);
  assert.equal(roas(5000, 0), null);
  assert.equal(ratio(null, 5), null);
});

test("basic formulas", () => {
  assert.equal(ctr({ clicks: 25, impressions: 1000 }), 2.5);
  assert.equal(cpc({ spend: 500, clicks: 25 }), 20);
  assert.equal(cpm({ spend: 500, impressions: 1000 }), 500);
  assert.equal(cpl(10000, 4), 2500);
  assert.equal(roas(60000, 20000), 3);
});

test("leads from Meta actions", () => {
  assert.equal(leadsFromActions([{ action_type: "lead", value: "7" }, { action_type: "onsite_conversion.lead_grouped", value: "7" }]), 7);
  assert.equal(leadsFromActions([{ action_type: "onsite_conversion.lead_grouped", value: "3" }, { action_type: "offsite_conversion.fb_pixel_lead", value: "2" }]), 5);
  assert.equal(leadsFromActions(undefined), 0);
  // messaging campaigns (WhatsApp/Direct): "Начало переписки" counts as a lead
  assert.equal(leadsFromActions([{ action_type: "onsite_conversion.messaging_conversation_started_7d", value: "1401" }]), 1401);
  assert.equal(leadsFromActions([{ action_type: "lead", value: "4" }, { action_type: "onsite_conversion.messaging_conversation_started_7d", value: "10" }]), 14);
});

test("budget minor units", () => {
  assert.equal(budgetFromMeta("500000", "KZT"), 5000);
  assert.equal(budgetToMeta(5000, "KZT"), 500000);
  assert.equal(budgetFromMeta("5000", "JPY"), 5000);
  assert.equal(budgetFromMeta(null, "KZT"), null);
});

test("classifyAd rules", () => {
  const base = { cpl: 2000, ctr: 1.5 };
  assert.equal(classifyAd({ spend: 100, impressions: 500, clicks: 5, leads: 0 }, base).verdict, "learning");
  assert.equal(classifyAd({ spend: 5000, impressions: 4000, clicks: 40, leads: 0 }, base).verdict, "pause");
  assert.equal(classifyAd({ spend: 4000, impressions: 4000, clicks: 60, leads: 4 }, base).verdict, "scale");
  assert.equal(classifyAd({ spend: 7000, impressions: 4000, clicks: 60, leads: 2 }, base).verdict, "pause");
  assert.equal(classifyAd({ spend: 2000, impressions: 4000, clicks: 60, leads: 1 }, base).verdict, "keep");
});
