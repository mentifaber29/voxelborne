// stuck1 (reactionLoop.ts): a chore of the body that circles, without a server. The reasons are the reactions' own words
// in the traces of 2026-12-08 (Dieter's hole; the runs in the cloud).
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOP_RULES, ReactionLoops, loopWords, reasonKey } from "./reactionLoop";

const HOLE = { x: 175, y: 60, z: 82 };
const DIG_OUT = "below ground with no pickaxe and nothing to make one (no 3 planks of one kind (nor its logs); no 3 iron ingots, no 3 cobblestone): up to the surface by hand";
const cleanUp = (blocks: number, off: number): string => `${blocks} of its helper blocks (a tower, a bridge, a step: a building site is left clean) within 24 blocks (the nearest ${off} off), nothing about any more`;
const S = 1000;

test("reasonKey: the same reason with other numbers is the same; another reason is another", () => {
  assert.equal(reasonKey(cleanUp(2, 5)), reasonKey(cleanUp(1, 2)));
  assert.notEqual(reasonKey(cleanUp(2, 5)), reasonKey("on its own pillar 1 up, nothing about any more"));
  assert.notEqual(reasonKey("one pickaxe (stone_pickaxe, 92 %), no spare: a stone_pickaxe made"), reasonKey("no shield, 7 iron ingots carried (3 left for the iron pickaxe): one made"));
});

test("Dieter's hole: dig_out and clean_up taking turns every 20 s are each found at their sixth start, and wait from then on", () => {
  const loops = new ReactionLoops();
  let found: Array<{ name: string; at: number }> = [];
  for (let i = 0; i < 6; i++) {
    const t = i * 40 * S;
    assert.equal(loops.held("dig_out", t, HOLE), null);
    const dug = loops.started("dig_out", DIG_OUT, t, { x: HOLE.x + (i % 3), y: HOLE.y - i, z: HOLE.z });
    if (dug) {
      loops.hold(dug, t);
      found.push({ name: "dig_out", at: t });
    }
    assert.equal(loops.held("clean_up", t + 20 * S, HOLE), null);
    const tidied = loops.started("clean_up", cleanUp(1 + (i % 2), 2 + i), t + 20 * S, { x: HOLE.x, y: HOLE.y + 3, z: HOLE.z + 1 });
    if (tidied) {
      loops.hold(tidied, t + 20 * S);
      found.push({ name: "clean_up", at: t + 20 * S });
    }
  }
  assert.deepEqual(found, [{ name: "dig_out", at: 200 * S }, { name: "clean_up", at: 220 * S }]);
  // Both wait now: for ten minutes at this place.
  assert.match(loops.held("dig_out", 240 * S, HOLE) ?? "", /^dig_out waits: it began 6 times in 200 s round \(177, 55, 82\) for the same reason$/);
  assert.ok(loops.held("clean_up", 240 * S, HOLE));
  assert.ok(loops.held("dig_out", 200 * S + LOOP_RULES.holdMs - 1, HOLE));
  assert.equal(loops.held("dig_out", 200 * S + LOOP_RULES.holdMs, HOLE), null);
  // Another chore never waits for them.
  assert.equal(loops.held("cook", 240 * S, HOLE), null);
  // After the hold the count begins anew: five more starts are no finding.
  found = [];
  for (let i = 0; i < 5; i++) assert.equal(loops.started("dig_out", DIG_OUT, 900 * S + i * 20 * S, HOLE), null);
});

test("a hold ends when the bot has left the place", () => {
  const loops = new ReactionLoops();
  for (let i = 0; i < 6; i++) {
    const found = loops.started("clean_up", cleanUp(2, 3), i * 10 * S, HOLE);
    // A finding alone holds nothing (BRAIN_STUCK=watch).
    assert.equal(loops.held("clean_up", i * 10 * S, HOLE), null);
    if (found) loops.hold(found, i * 10 * S);
  }
  assert.ok(loops.held("clean_up", 70 * S, { x: HOLE.x + LOOP_RULES.leave, y: HOLE.y, z: HOLE.z }));
  assert.equal(loops.held("clean_up", 71 * S, { x: HOLE.x + LOOP_RULES.leave + 1, y: HOLE.y, z: HOLE.z }), null);
  // And it is over for good, back at the place too.
  assert.equal(loops.held("clean_up", 72 * S, HOLE), null);
});

test("no finding: a chore for another reason each time, at another place each time, or spread over more than five minutes", () => {
  // The early gear, piece by piece (the runs that killed the dragon: four starts in five minutes, each for another piece).
  let loops = new ReactionLoops();
  const pieces = ["one pickaxe (stone_pickaxe, 92 %), no spare: a stone_pickaxe made", "no shield, 7 iron ingots carried: one made of 1 iron ingot and 6 planks", "the iron budget (6 iron ingots): an iron_pickaxe (3) made", "no water bucket, an iron pickaxe and a shield, 3 iron ingots: a bucket made", "no furnace carried: one made of 8 cobblestone", "no sword: a stone_sword made", "no axe: a stone_axe made"];
  for (const [i, why] of pieces.entries()) assert.equal(loops.started("early_gear", why, i * 20 * S, HOLE), null);
  // Gathering on a walk: the same reason, 20 blocks on each time.
  loops = new ReactionLoops();
  for (let i = 0; i < 12; i++) assert.equal(loops.started("gather", "3 oak_log 5 blocks away: gathered on the way", i * 20 * S, { x: i * 20, y: 64, z: 0 }), null);
  // Once a minute: never six within five minutes.
  loops = new ReactionLoops();
  for (let i = 0; i < 30; i++) assert.equal(loops.started("cook", "4 raw_beef carried, a furnace at hand: cooked", i * 61 * S, HOLE), null);
});

test("the cloud runs' three: a table not fetched six times in three minutes is found, with the words the model reads", () => {
  const loops = new ReactionLoops();
  let found = null;
  for (let i = 0; i < 6; i++) found = loops.started("early_gear", `no crafting table carried, ${86 + i} planks' worth of wood: the crafting table a cut left standing at (6, 99, -69), 3 off`, i * 35 * S, { x: 8, y: 99, z: -70 });
  assert.ok(found);
  assert.equal(found.starts, 6);
  assert.equal(
    loopWords(found),
    "early_gear began 6 times in 3 min round (8, 99, -70) for the same reason (no crafting table carried, 91 planks' worth of wood: the crafting table a cut left standing at (6, 99, -69), 3 off) and it is still so: it circles, so it waits now, for 10 min or until the bot is 32 blocks from here. What it wanted is not done; do it in a program if the task needs it"
  );
});
