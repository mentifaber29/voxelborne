// Round 20d2 without a server (docs/phases/20d2.md): the owner's word of 2026-12-04 on 20d's questions and the 20d review's
// finding, as pure decisions: the table fetch waits for the Nether helmet's gold (netherGold.ts goldFirstOf), the old helmet
// thrown out after the swap (helmetAhead.ts oldHelmetOf), and some of the overworld's cobblestone kept in the Nether for spare
// stone pickaxes unless enough iron or pickaxes are carried (pickaxePlan.ts cobbleKept), with z20g-s8's numbers (the trace of
// main 58b554ce, server 8).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { RENEW_ORE_REACH, helmetAheadKnobs, oldHelmetOf } from "./helmetAhead";
import { GOLD_AIM, GOLD_ORE_REACH, goldFirstOf, type GoldFirstState } from "./netherGold";
import { COBBLE_IRON_ENOUGH, SPARE_USES_ENOUGH, STONE_KEPT, cobbleKeepKnobs, cobbleKept, standInForStone, stoneKept } from "./pickaxePlan";

const knobsWere = { ...helmetAheadKnobs };
const cobbleWas = { ...cobbleKeepKnobs };
afterEach(() => {
  Object.assign(helmetAheadKnobs, knobsWere);
  Object.assign(cobbleKeepKnobs, cobbleWas);
});

test("20d2: the knobs are on by default, the far reach is the owner's 48", () => {
  assert.equal(helmetAheadKnobs.far, "on");
  assert.equal(helmetAheadKnobs.toss, "on");
  assert.equal(helmetAheadKnobs.goldFirst, "on");
  assert.equal(helmetAheadKnobs.tossRoom, "on");
  assert.equal(cobbleKeepKnobs.nether, "on");
  assert.equal(RENEW_ORE_REACH, 48);
  assert.ok(RENEW_ORE_REACH > GOLD_ORE_REACH);
});

// ---- the gold before the table fetch ----

/** 15a's hbroken drill: no golden helmet worn in the Nether, 4 gold ingots, an iron pickaxe, 12 dark oak logs carried. */
const HBROKEN: GoldFirstState = { knob: "on", rule: "helmet", nether: true, worn: false, due: false, worth: 4, pickaxe: true, table: true };

test("20d2: 15a's hbroken (no golden helmet, 4 ingots, a pickaxe, logs): the table fetch waits for the gold", () => {
  assert.match(goldFirstOf(HBROKEN) ?? "", /^the golden helmet's gold first \(no golden helmet worn in the Nether; a table at hand for its craft\)$/);
  // The line: the fetch as 19g2 has it.
  assert.equal(goldFirstOf({ ...HBROKEN, knob: "off" }), null);
});

test("20d2: the worn helmet due (the formula) holds the fetch too; worn and not due it does not", () => {
  assert.match(goldFirstOf({ ...HBROKEN, worn: true, due: true }) ?? "", /the worn one due for a new one/);
  assert.equal(goldFirstOf({ ...HBROKEN, worn: true, due: false }), null);
});

test("20d2: the fetch goes on where the gold cannot: out of the Nether, 15a's pieces, no pickaxe and short, no table without it", () => {
  assert.equal(goldFirstOf({ ...HBROKEN, nether: false }), null);
  assert.equal(goldFirstOf({ ...HBROKEN, rule: "pieces" }), null);
  assert.equal(goldFirstOf({ ...HBROKEN, pickaxe: false }), null);
  // The helmet's worth carried: the craft needs no pickaxe.
  assert.ok(goldFirstOf({ ...HBROKEN, pickaxe: false, worth: GOLD_AIM }));
  // No table at hand but the left one beyond 12: the fetch is what makes the craft possible.
  assert.equal(goldFirstOf({ ...HBROKEN, table: false }), null);
});

// ---- the old helmet thrown out ----

test("20d2: the old helmet to throw out is the one taken off (its uses), else the most worn", () => {
  assert.equal(oldHelmetOf([12], 12), 0);
  assert.equal(oldHelmetOf([77, 12], 12), 1);
  assert.equal(oldHelmetOf([40, 9, 30], 12), 1);
  assert.equal(oldHelmetOf([], 12), null);
});

// ---- the overworld's cobblestone kept in the Nether ----

const NETHER = { dimension: "minecraft:the_nether", pickaxeUses: 131 };

test("20d2: z20g-s8 at 128.6 (8 cobblestone, 7 blackstone, 8 iron, the model's mc.pillar): the line spent 4, the fix keeps them", () => {
  const carried = { cobblestone: 8, blackstone: 7, iron_ingot: 8, netherrack: 120 };
  cobbleKeepKnobs.nether = "off";
  assert.equal(stoneKept(carried, NETHER), false, "15 stone in all: above the 11 kept");
  assert.equal(standInForStone("cobblestone", carried, ["cobblestone", "netherrack"], NETHER), "cobblestone");
  cobbleKeepKnobs.nether = "on";
  assert.equal(cobbleKept(carried, NETHER), true);
  assert.equal(stoneKept(carried, NETHER), true);
  assert.equal(standInForStone("cobblestone", carried, ["cobblestone", "netherrack"], NETHER), "netherrack");
});

test("20d2: z20g-s8 at 138.4 (3 cobblestone, 24 blackstone, 2 iron, a new iron pickaxe): the last cobblestone kept", () => {
  const carried = { cobblestone: 3, blackstone: 24, iron_ingot: 2, netherrack: 128 };
  assert.equal(cobbleKept(carried, { dimension: "the_nether", pickaxeUses: 250 }), true);
  assert.equal(cobbleKept(carried, { dimension: "the_nether", pickaxeUses: 250 }, "off"), false);
});

test("20d2: not needed with enough iron (the reserve in full) or enough pickaxes (two spares' uses), nor out of the Nether", () => {
  const carried = { cobblestone: 9, blackstone: 20 };
  assert.equal(cobbleKept(carried, NETHER), true);
  assert.equal(cobbleKept({ ...carried, iron_ingot: COBBLE_IRON_ENOUGH }, NETHER), false);
  assert.equal(cobbleKept({ ...carried, iron_ingot: COBBLE_IRON_ENOUGH - 1 }, NETHER), true);
  assert.equal(cobbleKept(carried, { ...NETHER, pickaxeUses: SPARE_USES_ENOUGH }), false);
  assert.equal(cobbleKept(carried, { ...NETHER, pickaxeUses: SPARE_USES_ENOUGH - 1 }), true);
  assert.equal(cobbleKept(carried, { dimension: "minecraft:overworld", pickaxeUses: 0 }), false);
  assert.equal(cobbleKept(carried, {}), false);
});

test("20d2: above STONE_KEPT of the overworld's stone (cobbled deepslate counted with it) the rest may go; none carried, nothing kept", () => {
  assert.equal(cobbleKept({ cobblestone: STONE_KEPT + 1, blackstone: 3 }, NETHER), false);
  assert.equal(cobbleKept({ cobblestone: STONE_KEPT - 2, cobbled_deepslate: 2, blackstone: 3 }, NETHER), true);
  assert.equal(cobbleKept({ cobblestone: STONE_KEPT - 2, cobbled_deepslate: 3, blackstone: 3 }, NETHER), false);
  assert.equal(cobbleKept({ blackstone: 30 }, NETHER), false);
  // The 9f rule as before: 11 stone in all or fewer is kept anywhere.
  assert.equal(stoneKept({ blackstone: 11 }, {}), true);
});
