// 6h: the trade screen's offers as the body reads them, and the way from what is carried to 64 arrows
// (sticks to emeralds at the fletcher, emeralds to arrows; the sticks from planks and logs beyond the
// wood reserve).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOVICE_FLETCHER, offerText, planText, readOffers, tradePlan, type Offer, type RawTrade } from "./tradePlan";

const item = (name: string, count: number): { name: string; count: number } => ({ name, count });

test("the offers read from mineflayer's trades: today's price, the second item, the uses left, out of stock", () => {
  const raw: RawTrade[] = [
    { inputItem1: item("stick", 32), outputItem: item("emerald", 1), hasItem2: false, nbTradeUses: 3, maximumNbTradeUses: 16, tradeDisabled: false, realPrice: 32 },
    // Demand put the price up: realPrice, not the base count, is what the screen asks.
    { inputItem1: item("emerald", 1), outputItem: item("arrow", 16), hasItem2: false, nbTradeUses: 12, maximumNbTradeUses: 12, tradeDisabled: true, realPrice: 2 },
    { inputItem1: item("emerald", 1), inputItem2: item("gravel", 10), hasItem2: true, outputItem: item("flint", 10), nbTradeUses: 0, maximumNbTradeUses: 12, tradeDisabled: false, realPrice: 1 },
    // An empty slot (a broken packet) is left out.
    { inputItem1: null, outputItem: item("arrow", 16) }
  ];
  const offers = readOffers(raw);
  assert.deepEqual(offers, [
    { index: 0, give: [item("stick", 32)], get: item("emerald", 1), usesLeft: 13, maxUses: 16, disabled: false },
    { index: 1, give: [item("emerald", 2)], get: item("arrow", 16), usesLeft: 0, maxUses: 12, disabled: true },
    { index: 2, give: [item("emerald", 1), item("gravel", 10)], get: item("flint", 10), usesLeft: 12, maxUses: 12, disabled: false }
  ]);
  assert.equal(offerText(offers[0]), "32 stick -> 1 emerald (13 left)");
  assert.equal(offerText(offers[1]), "2 emerald -> 16 arrow (out of stock)");
  assert.equal(offerText(offers[2]), "1 emerald + 10 gravel -> 10 flint (12 left)");
  assert.deepEqual(readOffers(null), []);
});

const fletcher = (which: Array<0 | 1 | 2>): Offer[] => which.map((i, index) => ({ ...NOVICE_FLETCHER[i], index }));

test("64 arrows from 24 oak logs: 16 logs to 128 sticks, 4 emeralds, 4 trades of 16; the reserve (32 planks' worth, 8 logs) kept", () => {
  const plan = tradePlan({ oak_log: 24, crafting_table: 1 }, fletcher([0, 1]), "arrow", 64);
  assert.equal(plan.enough, true, JSON.stringify(plan));
  assert.deepEqual(plan.buy, { index: 1, times: 4, text: "1 emerald -> 16 arrow (12 left)" });
  assert.deepEqual(plan.sell, { index: 0, times: 4, text: "32 stick -> 1 emerald (16 left)", sticks: 128 });
  assert.deepEqual(plan.craft, { logs: 16, planks: 64, sticks: 128 });
  assert.equal(plan.after, 64);
  assert.equal(plan.kept, 32);
  assert.equal(planText(plan), "64 planks from 16 logs, 128 sticks from 64 planks; sell 32 stick -> 1 emerald x4; buy 1 emerald -> 16 arrow x4: 64 arrow");
});

test("with only the reserve (8 logs) the plan sells what is spare and says how many logs more", () => {
  const plan = tradePlan({ oak_log: 8 }, fletcher([0, 1]), "arrow", 64);
  // 8 logs are 32 planks, all kept (the owner's reserve since 2026-11-28): no sticks, no sale. 128 sticks are 16 logs: with the reserve 24, 16 more.
  assert.equal(plan.enough, false);
  assert.equal(plan.sell, null);
  assert.equal(plan.buy, null);
  assert.match(plan.short ?? "", /4 emeralds short: 16 more logs \(128 sticks\) beyond the 32 planks' worth kept as the wood reserve/);
  // 16 logs: 64 planks, 32 spare, 64 sticks, 2 emeralds, 32 arrows.
  const half = tradePlan({ oak_log: 16 }, fletcher([0, 1]), "arrow", 64);
  assert.deepEqual([half.sell?.times, half.buy?.times, half.after, half.craft.logs], [2, 2, 32, 8]);
  assert.match(half.short ?? "", /2 emeralds short: 8 more logs \(64 sticks\)/);
});

test("sticks and planks carried go first; emeralds carried pay first; arrows carried count", () => {
  // 40 sticks and 30 planks: 40 + (30 - 20) / 2 * 4 = 60 sticks, one sale; 2 emeralds carried: 3 trades.
  const plan = tradePlan({ stick: 40, oak_planks: 30, emerald: 2, arrow: 10 }, fletcher([0, 1]), "arrow", 48);
  assert.deepEqual([plan.sell?.times, plan.craft.sticks, plan.craft.planks, plan.craft.logs, plan.buy?.times, plan.after], [1, 0, 0, 0, 3, 58]);
  assert.equal(plan.enough, true);
  const paid = tradePlan({ emerald: 5 }, fletcher([1, 2]), "arrow", 64);
  assert.deepEqual([paid.sell, paid.buy?.times, paid.enough], [null, 4, true]);
  assert.deepEqual(tradePlan({ arrow: 70 }, fletcher([0, 1]), "arrow", 0).enough, true);
});

test("a fletcher without the arrow offer, or with it out of stock, or without the stick offer, says so", () => {
  assert.match(tradePlan({ oak_log: 30 }, fletcher([0, 2]), "arrow", 64).short ?? "", /no offer that gives arrow/);
  const out = fletcher([0, 1]).map((o) => (o.get.name === "arrow" ? { ...o, usesLeft: 0, disabled: true } : o));
  assert.match(tradePlan({ oak_log: 30 }, out, "arrow", 64).short ?? "", /out of stock .* restocks at its workstation/);
  assert.match(tradePlan({ oak_log: 30 }, fletcher([1, 2]), "arrow", 64).short ?? "", /it buys no sticks: bring emeralds/);
  // Two uses of the arrows left: 32 at most.
  const few = fletcher([0, 1]).map((o) => (o.get.name === "arrow" ? { ...o, usesLeft: 2 } : o));
  const p = tradePlan({ oak_log: 30 }, few, "arrow", 64);
  assert.deepEqual([p.buy?.times, p.sell?.times, p.after], [2, 2, 32]);
  assert.match(p.short ?? "", /its arrow offer has 2 trades left \(32 arrow\)/);
});

test("the flint offer (an emerald and 10 gravel) is bounded by the gravel carried", () => {
  const p = tradePlan({ emerald: 3, gravel: 25 }, fletcher([1, 2]), "flint", 30);
  assert.deepEqual([p.buy?.times, p.after, p.enough], [2, 20, false]);
  assert.match(p.short ?? "", /30 gravel for it \(25 carried\)/);
});
