// 19k2, built in round 20g (docs/phases/20g.md, "The owner's word on 19k's questions"): the owner's answer of 2026-12-04
// to 19k's open points. At the End's gate (endKit.ts endGateCheck) at least one pickaxe of stone or better beside any of
// the three ways, with the arrows' way that one enough (endGateKnobs.onePickaxe); the kit at the portal wants the towers' blocks
// under the gate's 32 arrows with a bow (endKitNeeds, endGateKnobs.kitArrows); the junk reflex keeps the gate's 192 plain blocks
// in the End run (junk.ts keepBlocksOf, junkEndKnobs.on). Copper still counts as stone.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setEndRun } from "./bowLock";
import { END_BLOCKS_NO_ARROWS, END_GATE_ARROWS, END_GATE_MEALS, endGateCheck, endGateKnobs, endGateRefusal, endKitNeeds, type EndKitView } from "./endKit";
import { END_RUN_KEEP_BLOCKS, KEEP_BLOCKS, junkEndKnobs, junkKeepKnobs, junkSurplus, keepBlocksOf } from "./junk";

// room1b (junk.ts junkKeepKnobs): this file pins the junk reflex's 128 outside the End's gate, so room1b's 192 is at its line here;
// room1.test.ts measures it.
junkKeepKnobs.room1b = false;

const view = (carried: Record<string, number>, pickaxes: EndKitView["pickaxes"] = [], arrows = carried.arrow ?? 0): EndKitView => ({ pickaxes, carried, arrows, food: 20 });
const stone = { name: "stone_pickaxe", left: 1, uses: 131 };
const KIT = { stone_sword: 1, water_bucket: 1 };
/** The arrows' way whole: a bow, 32 arrows, the 4 meals. */
const ARROWS = { ...KIT, bow: 1, arrow: 32, cooked_beef: 4 };
/** The blocks' way whole: 192 cobblestone, the 12 meals. */
const BLOCKS = { ...KIT, cobblestone: 192, cooked_beef: 12 };

function withKnob<T>(knobs: Record<string, boolean>, key: string, on: boolean, f: () => T): T {
  const was = knobs[key];
  knobs[key] = on;
  try {
    return f();
  } finally {
    knobs[key] = was;
  }
}

test("19k2 the arrows' way with no pickaxe: refused for the one pickaxe, in with one of stone; 19k's gate (the knob off) let it in", () => {
  const none = endGateCheck(view(ARROWS));
  assert.equal(none.ways.arrows, true);
  assert.equal(none.pickaxe, false);
  assert.deepEqual(none.missing, ["no pickaxe of stone or better (one with any of the 3 ways)"]);
  const words = endGateRefusal(none);
  assert.match(words, /^not into the End without its kit \(a dragon run: a sword, a water bucket, a pickaxe of stone or better, 12 meals \(4 with 32 arrows and a bow\), and one of: /);
  assert.match(words, /Get first: a pickaxe of stone or better: 3 cobblestone \(or 3 iron ingots\) and 2 sticks at a crafting table \(4 planks make one; now: /);
  assert.deepEqual(endGateCheck(view(ARROWS, [stone])).missing, [], "one stone pickaxe beside the arrows: in");
  assert.deepEqual(endGateCheck(view(ARROWS, [{ name: "stone_pickaxe", left: 0.2, uses: 26 }])).missing, [], "a used one (over WORN_TOOL) counts");
  assert.deepEqual(endGateCheck(view(ARROWS, [{ name: "copper_pickaxe", left: 1 }])).missing, [], "copper as stone");
  assert.deepEqual(endGateCheck(view(ARROWS, [{ name: "stone_pickaxe", left: 0.1, uses: 13 }])).missing, ["no pickaxe of stone or better (1 worn out; one with any of the 3 ways)"]);
  assert.equal(endGateCheck(view(ARROWS, [{ name: "wooden_pickaxe", left: 1 }, { name: "golden_pickaxe", left: 1 }])).pickaxe, false, "wooden and golden ones are none");
  withKnob(endGateKnobs, "onePickaxe", false, () => {
    assert.deepEqual(endGateCheck(view(ARROWS)).missing, [], "19k's gate: the arrows' way alone");
    assert.match(endGateRefusal(endGateCheck(view({ ...ARROWS, water_bucket: 0 }))), /^not into the End without its kit \(a dragon run: a sword, a water bucket, 12 meals/);
  });
});

test("19k2 the blocks' way with no pickaxe: refused; the words say how to make one of what is carried", () => {
  const none = endGateCheck(view({ ...BLOCKS, stick: 2, crafting_table: 1 }));
  assert.equal(none.ways.blocks, true);
  assert.deepEqual(none.missing, ["no pickaxe of stone or better (one with any of the 3 ways)"]);
  assert.match(endGateRefusal(none), /Get first: a pickaxe of stone or better: a stone_pickaxe of 3 cobblestone \(the crafting table carried set down and taken back\)/);
  assert.deepEqual(endGateCheck(view(BLOCKS, [stone])).missing, []);
});

test("19k2 the pickaxes' way stays 2 of stone or 1 of iron or diamond; with none of the ways and no pickaxe both are named", () => {
  assert.deepEqual(endGateCheck(view({ ...KIT, cooked_beef: 12 }, [stone, stone])).missing, []);
  assert.deepEqual(endGateCheck(view({ ...KIT, cooked_beef: 12 }, [{ name: "iron_pickaxe", left: 0.5 }])).missing, []);
  const one = endGateCheck(view({ ...KIT, cooked_beef: 12 }, [stone]));
  assert.deepEqual(one.missing.map((m) => m.replace(/:.*$/, "")), ["none of the 3 ways to the crystals"], "one stone pickaxe: no way, but the one pickaxe is there");
  const bare = endGateCheck(view({ ...KIT, cooked_beef: 12 }));
  assert.deepEqual(bare.missing.map((m) => m.replace(/[:(].*$/, "").trim()), ["none of the 3 ways to the crystals", "no pickaxe of stone or better"]);
});

test("19k2 z20d-s5 at the End's gate (433.8 min, as 19k's refusal named it: no pickaxe, 25 arrows and a bow, 88 blocks, 10 meals)", () => {
  const z20d = view({ ...KIT, bow: 1, arrow: 25, netherrack: 46, granite: 20, cobbled_deepslate: 9, terracotta: 13, cooked_porkchop: 10 });
  const check = endGateCheck(z20d);
  assert.deepEqual(check.missing.map((m) => m.replace(/[:(].*$/, "").trim()), ["none of the 3 ways to the crystals", "no pickaxe of stone or better", "only 10 of 12 meals"]);
  // With 7 arrows more: the arrows' way and its 4 meals, but still the one pickaxe.
  const more = endGateCheck({ ...z20d, carried: { ...z20d.carried, arrow: 32 }, arrows: 32 });
  assert.deepEqual(more.missing, ["no pickaxe of stone or better (one with any of the 3 ways)"]);
  assert.deepEqual(endGateCheck({ ...z20d, carried: { ...z20d.carried, arrow: 32 }, arrows: 32, pickaxes: [stone] }).missing, []);
});

test("19k2 the kit at the portal wants the towers' blocks under the gate's 32 arrows with a bow; 14d's any arrow with the knob off", () => {
  const kit = (arrows: number): number => endKitNeeds({ pickaxes: [stone], carried: { bow: 1, arrow: arrows, cobblestone: 100 }, arrows, food: 20 }).blocksWanted;
  assert.equal(END_GATE_ARROWS, 32);
  assert.equal(kit(0), END_BLOCKS_NO_ARROWS);
  assert.equal(kit(1), END_BLOCKS_NO_ARROWS);
  assert.equal(kit(31), END_BLOCKS_NO_ARROWS);
  assert.equal(kit(32), 0);
  withKnob(endGateKnobs, "kitArrows", false, () => {
    assert.equal(kit(1), 0);
    assert.equal(kit(0), END_BLOCKS_NO_ARROWS);
  });
  // No bow: none count (18n), whatever the knob.
  assert.equal(endKitNeeds({ pickaxes: [stone], carried: { arrow: 64 }, arrows: 64, food: 20 }).blocksWanted, END_BLOCKS_NO_ARROWS);
});

test("19k2 the junk reflex keeps the gate's 192 plain blocks in the End run, 128 else; JUNK_END_KEEP=off: 128", () => {
  assert.equal(END_RUN_KEEP_BLOCKS, END_BLOCKS_NO_ARROWS);
  // z19a-s1 twenty seconds before the portal: 228 plain blocks (128 cobblestone, 40 netherrack, 3 deepslate... as counted).
  const counts = { cobblestone: 146, netherrack: 40, cobbled_deepslate: 3, diorite: 2, gravel: 16 };
  assert.deepEqual(junkSurplus(counts, () => false, END_RUN_KEEP_BLOCKS), [], "191 plain blocks: all kept");
  const over = junkSurplus({ cobblestone: 200, netherrack: 40 }, () => false, END_RUN_KEEP_BLOCKS);
  assert.deepEqual(over, [{ name: "netherrack", count: 40 }, { name: "cobblestone", count: 8 }]);
  assert.deepEqual(junkSurplus({ cobblestone: 200, netherrack: 40 }), [{ name: "netherrack", count: 40 }, { name: "cobblestone", count: 200 - KEEP_BLOCKS }], "the default: 128");
  const bot = {};
  assert.equal(keepBlocksOf(bot as never), KEEP_BLOCKS, "no End run");
  setEndRun(bot, true);
  // 20g2 (descentKit20g2.test.ts): 192 only from the stronghold on; 19k2's line (junkEndKnobs.stronghold off) from the start.
  withKnob(junkEndKnobs, "stronghold", false, () => assert.equal(keepBlocksOf(bot as never), END_RUN_KEEP_BLOCKS, "the End run"));
  withKnob(junkEndKnobs, "on", false, () => assert.equal(keepBlocksOf(bot as never), KEEP_BLOCKS, "the knob off"));
  assert.equal(END_GATE_MEALS, 12);
});
