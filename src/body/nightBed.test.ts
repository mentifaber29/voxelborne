import assert from "node:assert/strict";
import { test } from "node:test";
import { bedCarried, bedMakings, bedSpots, bedTime, judgeBed, type BedState } from "./nightBed";

test("6p: a bed's makings: 3 wool of one colour, 3 planks of one kind, and a table near, carried or made", () => {
  assert.equal(bedMakings({ white_wool: 2, oak_planks: 12 }, true), null, "two wool");
  assert.equal(bedMakings({ white_wool: 1, red_wool: 2, oak_planks: 12 }, true), null, "wool of two colours does not mix");
  assert.deepEqual(bedMakings({ white_wool: 3, oak_planks: 3 }, true), { wool: "white_wool", bed: "white_bed", logs: [], table: "near" });
  assert.deepEqual(bedMakings({ red_wool: 4, oak_planks: 3, crafting_table: 1 }, false), { wool: "red_wool", bed: "red_bed", logs: [], table: "carried" });
  assert.equal(bedMakings({ white_wool: 3, oak_planks: 3 }, false), null, "no table and no planks for one");
  assert.deepEqual(bedMakings({ white_wool: 3, oak_planks: 7 }, false), { wool: "white_wool", bed: "white_bed", logs: [], table: "made" });
  // The table's craft may take either kind: made only when 3 of a kind stay for the bed whichever it takes.
  assert.deepEqual(bedMakings({ white_wool: 3, oak_planks: 3, birch_planks: 4 }, false)?.table, "made", "the table can only take the birch");
  assert.equal(bedMakings({ white_wool: 3, oak_planks: 5, birch_planks: 4 }, false)?.table, "made", "4 oak taken leaves the birch's 4, 4 birch the oak's 5");
  assert.equal(bedMakings({ white_wool: 3, oak_planks: 5, birch_planks: 2 }, false), null, "the table takes 4 oak, and then neither kind has 3");
  assert.deepEqual(bedMakings({ white_wool: 3, oak_planks: 2, spruce_log: 1 }, true), { wool: "white_wool", bed: "white_bed", logs: ["spruce_log"], table: "near" }, "a log made into planks");
  assert.deepEqual(bedMakings({ white_wool: 3, oak_log: 2 }, false), { wool: "white_wool", bed: "white_bed", logs: ["oak_log", "oak_log"], table: "made" }, "two logs: the bed's planks and the table's");
  assert.equal(bedMakings({ white_wool: 3, stripped_oak_log: 4 }, true), null, "stripped logs are not taken");
});

test("6p: a bed carried is any colour's", () => {
  assert.equal(bedCarried({ white_bed: 1, dirt: 3 }), "white_bed");
  assert.equal(bedCarried({ lime_bed: 1 }), "lime_bed");
  assert.equal(bedCarried({ white_wool: 3 }), null);
});

test("6p: bedtime is the night a bed works in, not its last half minute, or a thunderstorm", () => {
  assert.equal(bedTime(12541, false), false);
  assert.equal(bedTime(12542, false), true);
  assert.equal(bedTime(18000, false), true);
  assert.equal(bedTime(22799, false), true);
  assert.equal(bedTime(22800, false), false, "the morning comes by itself in half a minute");
  assert.equal(bedTime(6000, true), true);
  assert.equal(bedTime(24000 * 2 + 14000, false), true);
});

const state = (over: Partial<BedState> = {}): BedState => ({
  mode: "on",
  dimension: "overworld",
  time: 14000,
  thunder: false,
  surface: true,
  busy: false,
  calls: [],
  free: true,
  fighting: false,
  caged: false,
  wet: false,
  riding: false,
  sleeping: false,
  now: 1000,
  quietUntil: 0,
  cutQuietUntil: 0,
  use: "makings",
  monstersNear: 0,
  ...over
});

test("6p: the bed at night at the surface between programs, with a bed or its makings and no monster near", () => {
  const call = judgeBed(state());
  assert.ok(call);
  assert.equal(call.cut, false);
  assert.equal(call.use, "makings");
  assert.match(call.why, /sleep the night away/);
  assert.equal(judgeBed(state({ use: "carried" }))?.use, "carried");
  assert.equal(judgeBed(state({ use: "standing" }))?.use, "standing");
});

test("6p: no bed by day, below ground, in the Nether or the End, with a monster near, in a fight, in water, or with nothing to sleep in", () => {
  assert.equal(judgeBed(state({ time: 6000 })), null, "day");
  assert.equal(judgeBed(state({ surface: false })), null, "below ground: the work goes on as by day");
  assert.equal(judgeBed(state({ dimension: "the_nether" })), null, "a bed explodes in the Nether");
  assert.equal(judgeBed(state({ dimension: "the_end" })), null, "and in the End");
  assert.equal(judgeBed(state({ monstersNear: 1 })), null, "the game refuses a sleep with a monster within 8");
  assert.equal(judgeBed(state({ fighting: true })), null);
  assert.equal(judgeBed(state({ wet: true })), null);
  assert.equal(judgeBed(state({ caged: true })), null);
  assert.equal(judgeBed(state({ use: null })), null);
  assert.equal(judgeBed(state({ sleeping: true })), null);
  assert.equal(judgeBed(state({ now: 1000, quietUntil: 5000 })), null, "quiet after a sleep that did not come about");
  assert.equal(judgeBed(state({ mode: "off" })), null);
});

test("6p: into a program's walk or wait at night (not its digging, crafting or fight), once a minute; never with BED_WATCH=between", () => {
  const cut = judgeBed(state({ busy: true, calls: ["wait"] }));
  assert.equal(cut?.cut, true);
  assert.match(cut?.why ?? "", /cutting into the program's wait/);
  assert.equal(judgeBed(state({ busy: true, calls: ["goTo"] }))?.cut, true);
  assert.equal(judgeBed(state({ busy: true, calls: ["mine"] })), null);
  assert.equal(judgeBed(state({ busy: true, calls: ["goTo", "craft"] })), null);
  assert.equal(judgeBed(state({ busy: true, calls: [] })), null, "a program between calls (its own reckoning)");
  assert.equal(judgeBed(state({ busy: true, calls: ["wait"], free: false })), null);
  assert.equal(judgeBed(state({ busy: true, calls: ["wait"], cutQuietUntil: 5000 })), null);
  assert.equal(judgeBed(state({ busy: true, calls: ["wait"], mode: "between" })), null);
});

test("6p: where the bed goes: two cells in a row on the ground beside the bot, free, nothing over them, nearest first", () => {
  // A stone floor at y 63, air above; a stone block at (11, 64, 10) east of the bot at (10, 64, 10).
  const solid = new Set(["11,64,10"]);
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } => {
    if (y <= 63 || solid.has(`${x},${y},${z}`)) return { name: "stone", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
  const spots = bedSpots(lookup, { x: 10, y: 64, z: 10 });
  assert.ok(spots.length > 0);
  // Not east (the block there), so west, south or north first, one off.
  assert.deepEqual(spots[0].foot.y, 64);
  assert.equal(Math.abs(spots[0].foot.x - 10) + Math.abs(spots[0].foot.z - 10), 1);
  assert.ok(!spots.some((s) => s.foot.x === 11 && s.foot.z === 10), "not into the stone");
  for (const s of spots) assert.equal(Math.abs(s.head.x - s.foot.x) + Math.abs(s.head.z - s.foot.z), 1, "the head beside the foot, away from the bot");
  // The spawn point's room refused.
  const refused = bedSpots(lookup, { x: 10, y: 64, z: 10 }, (c) => c.x === 9 && c.z === 10);
  assert.ok(!refused.some((s) => (s.foot.x === 9 && s.foot.z === 10) || (s.head.x === 9 && s.head.z === 10)));
  // Over water or with a block over the bed's cells: none there.
  const wet = (x: number, y: number, z: number): { name: string; boundingBox: string } => (y <= 63 ? { name: "water", boundingBox: "empty" } : { name: "air", boundingBox: "empty" });
  assert.equal(bedSpots(wet, { x: 0, y: 64, z: 0 }).length, 0);
  const low = (x: number, y: number, z: number): { name: string; boundingBox: string } => (y <= 63 || y >= 65 ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  assert.equal(bedSpots(low, { x: 0, y: 64, z: 0 }).length, 0, "a block over the bed: it would be obstructed");
});
