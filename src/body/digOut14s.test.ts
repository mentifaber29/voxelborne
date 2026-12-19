// Round 14s (docs/phases/14s.md), part 2: the owner's emergency (digOut.ts): below ground in the overworld with no pickaxe and
// nothing to make one, up to the surface by hand, not round the cave. The pure judgement on z14c-s3's inventories (line
// d64ef2a1, server 3): at 206.9 min at y -39 over its portal, the wooden pickaxe broken, 1 plank, no stick.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DIG_OUT_AGAIN_MS, digOutKnobs, inHole, inShelter, judgeDigOut, shelterAt, type DigOutWatch } from "./digOut";

/** z14c-s3 at 206.9 min (the trace's state): nothing makes a pickaxe (1 plank, no stick, 3 cobbled deepslate, 2 cobblestone). */
const NO_TOOL: Record<string, number> = { birch_planks: 1, crafting_table: 1, cobbled_deepslate: 3, cobblestone: 2, coal: 16, raw_iron: 15, netherrack: 54, blaze_rod: 7, ender_pearl: 8, cooked_porkchop: 28 };

function watch(over: Partial<DigOutWatch> = {}): DigOutWatch {
  return { dimension: "overworld", underground: true, carried: NO_TOOL, tableNear: false, busy: false, calls: [], free: true, fighting: false, now: 1000, againAt: 0, cutQuietUntil: 0, unsafe: () => null, ...over };
}

function withKnob<T>(on: boolean, run: () => T): T {
  const was = digOutKnobs.handUp;
  digOutKnobs.handUp = on;
  try {
    return run();
  } finally {
    digOutKnobs.handUp = was;
  }
}

test("14s the knob's default: on (the fix)", () => {
  assert.equal(digOutKnobs.handUp, true);
});

test("14s z14c-s3 at 206.9 min: below ground, no pickaxe, nothing to make one: the climb by hand (the line: nothing)", () => {
  const call = withKnob(true, () => judgeDigOut(watch()));
  assert.equal(call?.cut, false);
  assert.match(call?.why ?? "", /^below ground with no pickaxe and nothing to make one \(no 2 sticks, nor planks or a log for them\): up to the surface by hand/);
  assert.equal(withKnob(false, () => judgeDigOut(watch())), null);
});

test("14s only the emergency: a pickaxe carried, or the makings of one, or above ground, or another world: nothing", () => {
  withKnob(true, () => {
    assert.equal(judgeDigOut(watch({ carried: { ...NO_TOOL, wooden_pickaxe: 1 } })), null, "a pickaxe carried (pickaxeFirst's and the walks' own)");
    assert.equal(judgeDigOut(watch({ carried: { ...NO_TOOL, birch_planks: 2 } })), null, "4 sticks of 2 planks and 3 cobbled deepslate: a stone pickaxe is made (pickaxeFirst)");
    assert.equal(judgeDigOut(watch({ carried: { ...NO_TOOL, oak_log: 1 } })), null, "a log: sticks, and the stone");
    assert.equal(judgeDigOut(watch({ carried: { ...NO_TOOL, iron_ingot: 3, stick: 2 } })), null, "iron and sticks");
    assert.equal(judgeDigOut(watch({ underground: false })), null, "at the surface");
    assert.equal(judgeDigOut(watch({ dimension: "the_nether" })), null);
    // No table and no wood for one: nothing makes a pickaxe, though the head and the sticks are there.
    assert.ok(judgeDigOut(watch({ carried: { cobblestone: 3, stick: 2 } })), "no table: the climb");
    assert.equal(judgeDigOut(watch({ carried: { cobblestone: 3, stick: 2 }, tableNear: true })), null, "a table at hand");
  });
});

test("14s when: between programs, or cutting a walk or a wait round the cave; never the model's own digging; not in a fight, not with a mob at hand", () => {
  withKnob(true, () => {
    assert.equal(judgeDigOut(watch({ busy: true, calls: ["goTo"] }))?.cut, true, "a walk round the cave");
    assert.equal(judgeDigOut(watch({ busy: true, calls: ["wait"] }))?.cut, true);
    assert.equal(judgeDigOut(watch({ busy: true, calls: ["pillar"] })), null, "the model's own way up");
    assert.equal(judgeDigOut(watch({ busy: true, calls: ["mine"] })), null);
    assert.equal(judgeDigOut(watch({ busy: true, calls: ["goTo", "mine"] })), null);
    assert.equal(judgeDigOut(watch({ busy: true, calls: [] })), null);
    assert.equal(judgeDigOut(watch({ busy: true, calls: ["goTo"], now: 10, cutQuietUntil: 20 })), null, "a cut not again at once");
    assert.equal(judgeDigOut(watch({ fighting: true })), null);
    assert.equal(judgeDigOut(watch({ free: false })), null);
    assert.equal(judgeDigOut(watch({ unsafe: () => "zombie 2 blocks away" })), null);
    assert.equal(judgeDigOut(watch({ now: 1000, againAt: 1000 + DIG_OUT_AGAIN_MS })), null, "after a climb that stopped below ground");
  });
});

test("hole1: the hole the idle routine dug for the night is no cave to climb out of (Dieter, 2026-12-08: dug in at dusk, climbed out 1.5 s later, 14 times)", () => {
  withKnob(true, () => {
    // Dieter's pockets then: no pickaxe, an axe, sand and dirt, no planks.
    const carried = { wooden_axe: 1, sand: 64, dirt: 46, furnace: 1, crafting_table: 2, cooked_mutton: 1 };
    assert.ok(judgeDigOut(watch({ carried })), "below ground with these pockets: the climb");
    assert.equal(judgeDigOut(watch({ carried, sheltered: true })), null, "in its own shelter: nothing climbs");
    assert.equal(judgeDigOut(watch({ carried, sheltered: true, busy: true, calls: ["wait"] })), null);
    const was = digOutKnobs.shelter;
    digOutKnobs.shelter = false;
    try {
      assert.ok(judgeDigOut(watch({ carried, sheltered: true })), "the knob off: the line before");
    } finally {
      digOutKnobs.shelter = was;
    }
  });
  // In the hole: the routine's own measure, within 1.5 of the floor cell's middle.
  const hole = { x: 175, y: 60, z: 81 };
  assert.equal(inHole({ x: 175.5, y: 60, z: 81.5 }, hole), true);
  assert.equal(inHole({ x: 175.3, y: 60.4, z: 81.7 }, hole), true);
  assert.equal(inHole({ x: 174.5, y: 64, z: 84.5 }, hole), false, "out at the surface beside it");
  assert.equal(inHole({ x: 175.5, y: 60, z: 81.5 }, null), false);
  const bot = { entity: { position: { x: 175.5, y: 60, z: 81.5 } } } as never;
  assert.equal(inShelter(bot), false, "no hole named");
  shelterAt(bot, hole);
  assert.equal(inShelter(bot), true);
  shelterAt(bot, null);
  assert.equal(inShelter(bot), false, "out of it, or a task came");
});
