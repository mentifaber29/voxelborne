// 20g2 (docs/phases/20g2.md): the owner's word of 2026-12-04 on 20g's questions. Digging in reckoned at 400 uses
// (Q2: descentKitKnobs.dig), the arrows' way wanting the wood for digging in too (Q3, "yes, 1 log": descentKitKnobs.arrowsDig),
// the spare one stone pickaxe's as built (Q1), and the junk reflex's 192 plain blocks only from the stronghold on (Q10:
// junk.ts keepBlocksOf, junkEndKnobs.stronghold; bowLock.ts noteStrongholdOn, marked by strongholdSearch.ts findStronghold once
// the stronghold is known). The kits are 20g's (descentKit20g.test.ts): the traces' own at "over the start".
import assert from "node:assert/strict";
import { test } from "node:test";
import { forgetStrongholdOn, noteStrongholdOn, setEndRun, strongholdOnFor } from "./bowLock";
import { type EndKitView } from "./endKit";
import { DESCENT_DIG_USES, DESCENT_DIG_USES_20G, DESCENT_SPARE_USES, descentDigUses, descentKitCheck, descentKitKnobs, descentShortWords } from "./descentKit";
import { END_RUN_KEEP_BLOCKS, KEEP_BLOCKS, junkEndKnobs, junkKeepKnobs, junkSurplus, keepBlocksOf } from "./junk";
import { findStronghold, forgetStronghold, presetStrongholdPoint } from "./strongholdSearch";

// room1b (junk.ts junkKeepKnobs): this file pins the junk reflex's 128 outside the End's gate, so room1b's 192 is at its line here;
// room1.test.ts measures it.
junkKeepKnobs.room1b = false;

const MAX: Record<string, number> = { wooden: 59, stone: 131, iron: 250, diamond: 1561 };

function kit(inv: Record<string, number>, dur: Record<string, number[]> = {}, food = 20): EndKitView {
  const pickaxes: Array<{ name: string; left: number; uses: number }> = [];
  for (const [name, n] of Object.entries(inv)) {
    if (!name.endsWith("_pickaxe")) continue;
    const shares = dur[name] ?? [];
    for (let i = 0; i < n; i++) {
      const left = shares[i] ?? 1;
      pickaxes.push({ name, left, uses: Math.round(left * MAX[name.split("_")[0]]) });
    }
  }
  const arrows = (inv.arrow ?? 0) + (inv.spectral_arrow ?? 0) + (inv.tipped_arrow ?? 0);
  return { pickaxes, carried: inv, arrows, food };
}

function withKnob<T>(knobs: Record<string, boolean>, key: string, on: boolean, f: () => T): T {
  const was = knobs[key];
  knobs[key] = on;
  try {
    return f();
  } finally {
    knobs[key] = was;
  }
}

/** z20d-s5 at 419.6 min, over the start's column (20g's case): no pickaxe, 1 stick, a table, 24 arrows and a bow, 88 blocks. */
const Z20D = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, coal: 14, terracotta: 13, nether_bricks: 2, granite: 20, shield: 2, feather: 28, brown_wool: 3, furnace: 1, arrow: 24, string: 8, blaze_rod: 1, iron_ingot: 1, bone: 10, warped_roots: 3, stick: 1, rotten_flesh: 9, flint: 1, blackstone: 2, wheat_seeds: 2, cooked_beef: 1, soul_sand: 9, gold_ingot: 1, orange_terracotta: 1, crafting_table: 1, gold_nugget: 8, cooked_porkchop: 16, golden_helmet: 1, cobbled_deepslate: 9, stone_sword: 1, water_bucket: 1, bow: 1, chicken: 2, sandstone: 3, rabbit: 5, netherrack: 46, ender_eye: 16 };
/** z19a-s1 at 305.1: one stone pickaxe at 57 %, 2 planks and 1 stick, 17 arrows and no bow, 218 blocks. */
const Z19A = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, warped_roots: 10, white_dye: 1, warped_nylium: 5, iron_ingot: 1, jungle_door: 3, oak_planks: 2, coal: 7, crafting_table: 2, feather: 7, flint_and_steel: 1, furnace: 1, nether_brick_fence: 2, jungle_boat: 1, golden_helmet: 1, cooked_porkchop: 9, moss_block: 9, string: 3, arrow: 17, gravel: 16, warped_fungus: 1, diorite: 2, rotten_flesh: 4, soul_soil: 8, gray_wool: 2, soul_sand: 19, ender_eye: 13, leather: 2, water_bucket: 1, netherrack: 40, stone_sword: 1, stick: 1, cobblestone: 146, cobbled_deepslate: 3, stone_pickaxe: 1, shield: 1 };
/** The arrows' way whole besides the pickaxes: a bow, 32 arrows, a table, no stick and no wood, 10 meals. */
const ARROWS = { bow: 1, arrow: 32, crafting_table: 1, cobblestone: 20, cooked_beef: 10, stone_sword: 1, water_bucket: 1 };

test("20g2 Q2: digging in at 400 (20g's 300 the line); z20d-s5 then wants 635 and still 2 logs", () => {
  assert.equal(DESCENT_DIG_USES, 400);
  assert.equal(DESCENT_DIG_USES_20G, 300);
  assert.equal(descentDigUses(), 400);
  withKnob(descentKitKnobs, "dig", false, () => assert.equal(descentDigUses(), 300));
  const c = descentKitCheck(kit(Z20D, {}, 15));
  assert.equal(c.wood.wanted, 400 + 104 + DESCENT_SPARE_USES, "635: 400 to dig in, 104 bricks, a spare 131");
  assert.equal(c.wood.logs, 2, "2 logs: 17 sticks, 8 stone pickaxes, 1048 uses (as at 300)");
  assert.match(descentShortWords(c), /^wood: the pickaxes carried have 0 uses and the sticks and wood carried make 0 more, 635 wanted \(about 400 to dig in, 104 stone bricks for the 192 blocks, a spare 131\); and no way of 32 arrows \(24 carried, 28 with what is carried\): 2 logs make the sticks for the pickaxes; /);
  // 20g's arena restock took 4 logs there: 2096 to make, enough at 400 as at 300; 2 logs are enough, 1 is 111 short (11 at 300).
  assert.equal(descentKitCheck(kit({ ...Z20D, oak_log: 4 })).wood.short, false);
  assert.equal(descentKitCheck(kit({ ...Z20D, oak_log: 2 })).wood.short, false);
  const one = descentKitCheck(kit({ ...Z20D, oak_log: 1 }));
  assert.equal(one.wood.short, true);
  assert.equal(one.wood.wanted - one.wood.makeable, 111);
  withKnob(descentKitKnobs, "dig", false, () => assert.equal(descentKitCheck(kit({ ...Z20D, oak_log: 1 })).wood.wanted - 524, 11));
});

test("20g2 Q2: a kit carrying the line's 535 uses for z20d-s5's wants (2 iron pickaxes and a stone one at 27 %) is enough at 300, 100 short at 400: 1 log", () => {
  const view = { ...kit(Z20D), pickaxes: [{ name: "iron_pickaxe", left: 1, uses: 250 }, { name: "iron_pickaxe", left: 1, uses: 250 }, { name: "stone_pickaxe", left: 0.27, uses: 35 }] };
  withKnob(descentKitKnobs, "dig", false, () => assert.equal(descentKitCheck(view).wood.short, false, "535 of 535"));
  const c = descentKitCheck(view);
  assert.equal(c.wood.carried, 535);
  assert.equal(c.wood.wanted, 635);
  assert.equal(c.wood.short, true);
  assert.equal(c.wood.logs, 1, "9 sticks: 4 stone pickaxes of the deepslate and the dug stone, 524 more");
});

test("20g2 Q2: the wins' kits still go down at once at 400; z19a-s1 wants 531 and 1 log, as at 300", () => {
  const z19a = descentKitCheck(kit(Z19A, { stone_pickaxe: [0.57] }));
  assert.equal(z19a.wood.wanted, 400 + DESCENT_SPARE_USES);
  assert.equal(z19a.wood.logs, 1);
  // The wins (descentKit20g.test.ts's kits, the wood's numbers at 400): z13e-s5 637 of 1323, z15d-s4 643 of 1628, z17h-s9 588
  // of 2300, z20c-s3 571 of 2656, z18c-s3 (the arrows' way, 5 stone pickaxes) 400 of 2358; z18d-s5 704 of 1113.
  const Z17H = { iron_pickaxe: 1, oak_log: 4, stick: 2, crafting_table: 1, cobblestone: 7, netherrack: 121, dirt: 2, cooked_beef: 31, arrow: 6, flint: 2, feather: 12 };
  const z17h = descentKitCheck(kit(Z17H, { iron_pickaxe: [0.29] }));
  assert.equal(z17h.wood.wanted, 400 + (192 - 130) + DESCENT_SPARE_USES);
  assert.equal(z17h.wood.short, false);
});

test("20g2 Q3: with 32 arrows and a bow, one stone pickaxe and no sticks: 1 log for digging in (8 sticks, 4 stone pickaxes)", () => {
  const c = descentKitCheck(kit({ ...ARROWS, stone_pickaxe: 1 }));
  assert.equal(c.arrows.way, true);
  assert.equal(c.wood.one, true);
  assert.equal(c.wood.pickaxe, false, "the gate's one pickaxe is there");
  assert.equal(c.wood.bricks, 0);
  assert.equal(c.wood.wanted, DESCENT_DIG_USES, "no bricks and no spare: the dig-in's");
  assert.equal(c.wood.carried, 131);
  assert.equal(c.wood.short, true);
  assert.equal(c.wood.logs, 1);
  assert.equal(c.food.wanted, 4 + 6);
  assert.match(descentShortWords(c), /^wood: the pickaxes carried have 131 uses and the sticks and wood carried make 0 more, 400 wanted to dig in \(with the way of 32 arrows no bricks and no spare\): 1 log makes the sticks for the pickaxes$/);
  // 1 log: 4 planks, 8 sticks, 4 stone pickaxes of the cobblestone and the dug stone: 655 of 400.
  assert.equal(descentKitCheck(kit({ ...ARROWS, stone_pickaxe: 1, oak_log: 1 })).wood.short, false);
  // The line (19k2's one pickaxe only): no wood.
  withKnob(descentKitKnobs, "arrowsDig", false, () => {
    const line = descentKitCheck(kit({ ...ARROWS, stone_pickaxe: 1 }));
    assert.equal(line.wood.short, false);
    assert.equal(line.wood.wanted, 0);
  });
  // An iron pickaxe and no sticks (250 of 400): 1 log too; a diamond one (1561): none.
  assert.equal(descentKitCheck(kit({ ...ARROWS, iron_pickaxe: 1 })).wood.logs, 1);
  assert.equal(descentKitCheck(kit({ ...ARROWS, diamond_pickaxe: 1 })).wood.short, false);
  // Sticks carried for the dig-in: 6 sticks (3 stone pickaxes more, 524) none; 4 sticks (393) still 1 log.
  assert.equal(descentKitCheck(kit({ ...ARROWS, stone_pickaxe: 1, stick: 6 })).wood.short, false);
  assert.equal(descentKitCheck(kit({ ...ARROWS, stone_pickaxe: 1, stick: 4 })).wood.logs, 1);
  // No table: the first log's 4 planks make the table: 2 logs.
  assert.equal(descentKitCheck(kit({ ...ARROWS, crafting_table: 0, stone_pickaxe: 1 })).wood.logs, 2);
});

test("20g2 Q3: the arrows' way with no pickaxe and 1 stick: the gate's one pickaxe and the dig-in both named, 1 log", () => {
  const c = descentKitCheck(kit({ ...ARROWS, stick: 1 }));
  assert.equal(c.wood.pickaxe, true);
  assert.equal(c.wood.short, true);
  assert.equal(c.wood.logs, 1, "9 sticks: 4 stone pickaxes, 524");
  assert.match(descentShortWords(c), /^wood: no pickaxe of stone or better carried \(one wanted beside the way of 32 arrows, the End's gate\), and the pickaxes carried have 0 uses and the sticks and wood carried make 0 more, 400 wanted to dig in \(with the way of 32 arrows no bricks and no spare\): 1 log makes the sticks for the pickaxes$/);
  // With 3 sticks: a stone pickaxe of the cobblestone (131), 1 stick left: still short of the dig-in, 1 log.
  const three = descentKitCheck(kit({ ...ARROWS, stick: 3 }));
  assert.equal(three.wood.pickaxe, false);
  assert.equal(three.wood.makeable, 131);
  assert.equal(three.wood.logs, 1);
  // The line: 20g's words (the pickaxe only).
  withKnob(descentKitKnobs, "arrowsDig", false, () => assert.match(descentShortWords(descentKitCheck(kit({ ...ARROWS, stick: 1 }))), /^wood: no pickaxe of stone or better carried and none to make of the sticks and wood carried, one wanted beside the way of 32 arrows \(the End's gate\): 1 log makes the sticks for it$/));
});

test("20g2 Q1: the spare stays one stone pickaxe's uses", () => {
  assert.equal(DESCENT_SPARE_USES, 131);
});

test("20g2 Q10: the junk reflex keeps 192 plain blocks only from the stronghold on, 128 before; JUNK_END_STRONGHOLD=off: 192 from the run's start", () => {
  const bot = {};
  setEndRun(bot, true);
  assert.equal(strongholdOnFor(bot), false);
  assert.equal(keepBlocksOf(bot as never), KEEP_BLOCKS, "the End run before the stronghold: 128");
  const counts = { cobblestone: 160, netherrack: 40 };
  assert.deepEqual(junkSurplus(counts, () => false, keepBlocksOf(bot as never)), [{ name: "netherrack", count: 40 }, { name: "cobblestone", count: 32 }]);
  withKnob(junkEndKnobs, "stronghold", false, () => assert.equal(keepBlocksOf(bot as never), END_RUN_KEEP_BLOCKS, "the line: 192 from the start"));
  noteStrongholdOn(bot);
  assert.equal(strongholdOnFor(bot), true);
  assert.equal(keepBlocksOf(bot as never), END_RUN_KEEP_BLOCKS, "from the stronghold on: 192");
  assert.deepEqual(junkSurplus(counts, () => false, keepBlocksOf(bot as never)), [{ name: "netherrack", count: 8 }]);
  withKnob(junkEndKnobs, "on", false, () => assert.equal(keepBlocksOf(bot as never), KEEP_BLOCKS, "19k2's keep off: 128"));
  // Not in an End run: 128 whatever the mark.
  setEndRun(bot, false);
  assert.equal(keepBlocksOf(bot as never), KEEP_BLOCKS);
  setEndRun(bot, true);
  forgetStrongholdOn(bot);
  assert.equal(keepBlocksOf(bot as never), KEEP_BLOCKS);
  // In the End (past the stronghold) with no mark (a drill begun there): 192.
  const inEnd = { game: { dimension: "the_end" } };
  setEndRun(inEnd, true);
  assert.equal(keepBlocksOf(inEnd as never), END_RUN_KEEP_BLOCKS);
});

test("20g2 Q10: mc.findStronghold marks the stronghold known once its point is (a drill's preset point), and a new search drops it", async () => {
  const bot = { game: { dimension: "overworld" }, entity: { position: { x: 0, y: 64, z: 0 } }, inventory: { slots: [] }, emit: () => true } as never;
  setEndRun(bot, true);
  presetStrongholdPoint(bot, { x: 400, z: 400 }, "the lines");
  assert.equal(strongholdOnFor(bot), false, "the preset alone is the search's memory, not yet a call of the search");
  // The search's first round marks it before anything else (an aborted call ends there).
  await assert.rejects(findStronghold({ bot, signal: AbortSignal.abort(), hand: undefined as never, activity: { fighting: false } }, { maxSeconds: 30 }), (e: { code?: string }) => e.code === "aborted");
  assert.equal(strongholdOnFor(bot), true);
  assert.equal(keepBlocksOf(bot), END_RUN_KEEP_BLOCKS);
  forgetStronghold(bot);
  assert.equal(strongholdOnFor(bot), false);
  assert.equal(keepBlocksOf(bot), KEEP_BLOCKS);
  setEndRun(bot, false);
});
