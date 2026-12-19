// Round 7d: the break-off's way out and its walls (walls.ts), pure. The z1n-s5 pillar in its waterfall (the line's
// search: "a pocket of 1 cells"; its walls: 0 of 8 placed), the step down beside the feet, a carpet in a low cave
// (z1n-s8's lush cave), and the plan's verdicts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { REPLACEABLE } from "./blocks";
import type { EntityInfo } from "./observe";
import { reachableCells, shutInBy } from "./reflexes";
import { boxOf, edgeWallKnobs, landingOf, planWalls, wayOutCells, type CellLookup } from "./walls";

/** A world from a list of blocks (anything not listed is air), within 40 of the origin; stone below y -10. */
function world(blocks: Record<string, string>): CellLookup {
  return (x, y, z) => {
    if (Math.abs(x) > 40 || Math.abs(z) > 40 || y < -12 || y > 30) return null;
    const name = blocks[`${x},${y},${z}`] ?? (y < -10 ? "stone" : "air");
    const box = name === "air" || name === "water" || name === "short_grass" || name === "torch" ? "empty" : "block";
    return { name, boundingBox: box };
  };
}
const fill = (b: Record<string, string>, lo: [number, number, number], hi: [number, number, number], name: string): void => {
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) b[`${x},${y},${z}`] = name;
};
const replaceable = (name: string): boolean => REPLACEABLE.has(name);
const zombie = (x: number, y: number, z: number) => ({ name: "zombie", box: boxOf({ x, y, z }, 0.6, 1.95) });

/**
 * z1n-s5 at 10.635: the bot on the top of its own dirt pillar (x 0, 7 high from the floor at y -1), water flowing over
 * the top and down round it into a pool on the floor, the zombies in the water of the gap east of it, the ledge they
 * came from past the gap (x 2 on, one higher than the bot's feet, as the death's stone step at 7718).
 */
function pillar(): Record<string, string> {
  const b: Record<string, string> = {};
  fill(b, [-8, -10, -6], [24, -1, 6], "stone"); // the floor
  fill(b, [2, 0, -6], [24, 6, 6], "stone"); // the ledge's rock, its top at y 6: the feet at 7, one over the bot's (the cave on east of it)
  fill(b, [0, 0, 0], [0, 5, 0], "dirt"); // the pillar: the feet at 6
  fill(b, [1, 0, 0], [1, 6, 0], "water"); // the gap east of the pillar, water to the top
  // The gap's sides: rock up to 4 only (in the death the cells round the pillar's top touched nothing solid).
  fill(b, [1, 0, -1], [1, 4, -1], "stone");
  fill(b, [1, 0, 1], [1, 4, 1], "stone");
  // The water flowing over the top and falling round the pillar to the pool on the floor.
  b["0,6,0"] = "water";
  for (const [x, z] of [[-1, 0], [0, -1], [0, 1]]) fill(b, [x, 0, z], [x, 6, z], "water");
  fill(b, [-6, 0, -4], [-1, 0, 4], "water");
  return b;
}

test("z1n-s5's pillar in the waterfall: the line's search sees a pocket of 1 cell; the new one swims and sinks out, and finds the floor and the ledge", () => {
  const lookup = world(pillar());
  const old = reachableCells(lookup, { x: 0, y: 6, z: 0 });
  assert.equal(old.length, 1, "the line: a pocket of 1");
  assert.equal(old.enclosed, true);
  const cells = wayOutCells(lookup, { x: 0, y: 6, z: 0 });
  assert.ok(cells.length > 100, `${cells.length} cells`);
  assert.ok(cells.some((c) => c.y === 0 && c.x <= -3), "down the water to the pool on the floor");
  assert.ok(cells.some((c) => c.x >= 4 && c.y === 7 && !c.swim), "across the gap's water onto the ledge");
  assert.ok(cells.some((c) => c.swim), "swum cells");
});

test("z1n-s5's pillar: the walls cannot close (three sides water over the drop, nothing to place against; the zombie in the fourth)", () => {
  const lookup = world(pillar());
  const plan = planWalls(lookup, { x: 0, y: 6, z: 0 }, [zombie(1.3, 5.7, 0.4)], replaceable);
  assert.equal(plan.canClose, false, plan.why);
  assert.equal(plan.toFill, 0, plan.why);
  const east = plan.sides.find((s) => s.name === "east")!;
  assert.equal(east.state, "held", east.why);
  for (const name of ["west", "north", "south"]) assert.equal(plan.sides.find((s) => s.name === name)!.state, "open", plan.why);
  assert.match(plan.why, /west nothing to place against \(water\)/);
});

test("a flat floor in the open: all 8 cells to fill, the walls close; a zombie in one side: held, still closes; zombies in two (z1o-s1) or three: no", () => {
  const b: Record<string, string> = {};
  fill(b, [-8, -10, -8], [8, -1, 8], "stone");
  const lookup = world(b);
  const open = planWalls(lookup, { x: 0, y: 0, z: 0 }, [], replaceable);
  assert.equal(open.toFill, 8);
  assert.equal(open.canClose, true);
  const one = planWalls(lookup, { x: 0, y: 0, z: 0 }, [zombie(1.5, 0, 0.5)], replaceable);
  assert.equal(one.held, 1);
  assert.equal(one.toFill, 6, one.why);
  assert.equal(one.canClose, true, one.why);
  const two = planWalls(lookup, { x: 0, y: 0, z: 0 }, [zombie(0.5, 0, -0.7), zombie(1.5, 0, 0.3)], replaceable);
  assert.equal(two.held, 2, two.why);
  assert.equal(two.canClose, false, "two striking at once, walls or not");
  const three = planWalls(lookup, { x: 0, y: 0, z: 0 }, [zombie(1.5, 0, 0.5), zombie(-0.5, 0, 0.5), zombie(0.5, 0, 1.5)], replaceable);
  assert.equal(three.held, 3);
  assert.equal(three.canClose, false, "three held");
});

test("a step down beside the feet: a base block on the lower floor first, then the feet's and the head's (the side is fillable)", () => {
  const b: Record<string, string> = {};
  fill(b, [-8, -10, -8], [8, -2, 8], "stone"); // the lower floor: feet at -1
  fill(b, [-8, -1, -8], [0, -1, 8], "stone"); // the bot's floor: x <= 0, feet at 0
  const plan = planWalls(world(b), { x: 0, y: 0, z: 0 }, [], replaceable);
  const east = plan.sides.find((s) => s.name === "east")!;
  assert.equal(east.state, "fill", east.why);
  assert.deepEqual(east.cells.map((c) => [c.level, c.state, c.own]), [[-1, "fill", true], [0, "fill", false], [1, "fill", false]]);
  assert.equal(plan.canClose, true, plan.why);
});

// 27b (docs/phases/27b.md, the owner's word: a side over a drop counts as a wall no more): changed from "the sides are drops, the walls
// count as shut" (7d's rule, kept as the line with edgeWallKnobs.helper off) to a helper under each edge and the two cells on it.
test("27b: a pillar's top with a drop all round and no water: each side a helper under its edge (against the pillar's side), then the two on it; the line: drops counted shut", () => {
  const b: Record<string, string> = {};
  fill(b, [-8, -10, -8], [8, -1, 8], "stone");
  fill(b, [0, 0, 0], [0, 5, 0], "dirt");
  const plan = planWalls(world(b), { x: 0, y: 6, z: 0 }, [], replaceable);
  assert.ok(plan.sides.every((s) => s.state === "fill"), plan.why);
  for (const s of plan.sides) assert.deepEqual(s.cells.map((c) => [c.x, c.y, c.z, c.level, c.state, c.own, c.edge ?? false]), [[s.dx, 5, s.dz, -1, "fill", true, true], [s.dx, 6, s.dz, 0, "fill", false, false], [s.dx, 7, s.dz, 1, "fill", false, false]], s.name);
  assert.equal(plan.canClose, true);
  assert.equal(plan.toFill, 12);
  edgeWallKnobs.helper = false;
  try {
    const line = planWalls(world(b), { x: 0, y: 6, z: 0 }, [], replaceable);
    assert.ok(line.sides.every((s) => s.state === "drop"), line.why);
    assert.equal(line.canClose, true);
    assert.equal(line.toFill, 0);
  } finally {
    edgeWallKnobs.helper = true;
  }
});

// 27b: the pillar's sides with no helper (planWalls's `edge` refusing it), so that the feet cells stay with no face under them: with the
// helper (27b) they are filled on it.
test("the head cells by a ceiling: filled against its underside (seen from below); a feet cell against the block over it never", () => {
  const b: Record<string, string> = {};
  fill(b, [-8, -10, -8], [8, -1, 8], "stone");
  fill(b, [0, 0, 0], [0, 5, 0], "dirt");
  fill(b, [-3, 8, -3], [3, 8, 3], "stone"); // a ceiling over the head cells (the bot's head at 7, the cells at 7 under it)
  const plan = planWalls(world(b), { x: 0, y: 6, z: 0 }, [], replaceable, undefined, undefined, () => false);
  for (const s of plan.sides) {
    const head = s.cells.find((c) => c.level === 1)!;
    const feet = s.cells.find((c) => c.level === 0)!;
    assert.equal(head.state, "fill", `${s.name}: the head cell under the ceiling`);
    assert.equal(feet.state, "float", `${s.name}: the feet cell (the head cell over it is no face it sees)`);
  }
});

test("a moss carpet in a passage two high: walked through by the new search, a wall to the line's", () => {
  const b: Record<string, string> = {};
  fill(b, [-30, -10, -1], [30, -1, 1], "stone");
  fill(b, [-30, 2, -1], [30, 2, 1], "stone"); // the ceiling: two high
  fill(b, [-30, 0, -1], [30, 1, -1], "stone");
  fill(b, [-30, 0, 1], [30, 1, 1], "stone");
  fill(b, [3, 0, 0], [3, 0, 0], "moss_carpet");
  const lookup = world(b);
  const old = reachableCells(lookup, { x: 0, y: 0, z: 0 });
  assert.ok(!old.some((c) => c.x > 3), "the line stops at the carpet");
  const cells = wayOutCells(lookup, { x: 0, y: 0, z: 0 });
  assert.ok(cells.some((c) => c.x >= 10), "the new one goes on over it");
});

test("in the air (a jump, a fall): the search starts where the bot comes down", () => {
  const b: Record<string, string> = {};
  fill(b, [-8, -10, -8], [8, -1, 8], "stone");
  const lookup = world(b);
  assert.deepEqual(landingOf(lookup, { x: 0, y: 3, z: 0 }), { x: 0, y: 0, z: 0 });
  assert.deepEqual(landingOf(lookup, { x: 0, y: 0, z: 0 }), { x: 0, y: 0, z: 0 });
  const p = pillar();
  assert.deepEqual(landingOf(world(p), { x: -1, y: 5, z: 0 }), { x: -1, y: 5, z: 0 }, "in the falling water: there");
});

test("a fall onto dry ground of more than 3 is no way; into water it is", () => {
  const b: Record<string, string> = {};
  fill(b, [-8, -10, -8], [8, -1, 8], "stone");
  fill(b, [-8, 0, -8], [0, 5, 8], "stone"); // a cliff top at x <= 0 (feet 6), the ground east 6 lower
  const dry = wayOutCells(world(b), { x: 0, y: 6, z: 0 });
  assert.ok(!dry.some((c) => c.y === 0), "not down the cliff");
  fill(b, [1, 0, -8], [8, 0, 8], "water");
  const wet = wayOutCells(world(b), { x: 0, y: 6, z: 0 });
  assert.ok(wet.some((c) => c.y === 0), "down into the water");
});

/** A fake bot over a world of the test's blocks, for shutInBy. */
function botOver(blocks: Record<string, string>, at: [number, number, number]) {
  const names = ["air", "stone", "water", "dirt", "moss_carpet"];
  const states = names.map((name) => ({ name, boundingBox: name === "air" || name === "water" ? "empty" : "block" }));
  const lookup = world(blocks);
  return {
    entity: { position: new Vec3(at[0], at[1], at[2]) },
    registry: { blocksByStateId: Object.fromEntries(states.map((s, i) => [i, s])) },
    world: {
      getBlockStateId: (p: Vec3) => {
        const b = lookup(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
        return b ? Math.max(0, names.indexOf(b.name)) : undefined;
      }
    }
  } as unknown as Bot;
}
const hostile = (name: string, x: number, y: number, z: number): EntityInfo => ({ id: 1, name, kind: "hostile", position: { x, y, z }, distance: 0 }) as EntityInfo;

/** A closed cave: a hall 25 long and 3 wide (x -12 to 12, z -1 to 1, 3 high) and a passage north from its west part. */
function closedCave(): Record<string, string> {
  const b: Record<string, string> = {};
  fill(b, [-14, -10, -14], [14, 6, 14], "stone");
  fill(b, [-12, 0, -1], [12, 2, 1], "air");
  fill(b, [-10, 0, -11], [-10, 2, -2], "air");
  return b;
}

test("z1n-s8's lush cave: a closed cave of fewer than 300 cells with room to get 14 from the skeleton 7.5 off is no pocket; a room 2 by 4, or a hall with no cell 14 from them, is", () => {
  const cave = botOver(closedCave(), [-4.5, 0, 0.5]);
  assert.equal(shutInBy(cave, [hostile("skeleton", 3.5, 0, 0.5)]), null, "room to get away (the passage's end is 17 off)");
  // The same cave with zombies at hand and round: no cell 14 from all of them.
  const crowded = shutInBy(cave, [hostile("zombie", -3.5, 0, 0.5), hostile("zombie", 2, 0, 0), hostile("zombie", -10, 0, -8), hostile("zombie", 10, 0, 0)]);
  assert.match(crowded ?? "", /^a pocket of \d+ cells shut in all round, none 14 from the 4$/);
  const small: Record<string, string> = {};
  fill(small, [-14, -10, -14], [14, 8, 14], "stone");
  fill(small, [0, 0, 0], [3, 6, 1], "air");
  assert.match(shutInBy(botOver(small, [0.5, 0, 0.5]), [hostile("zombie", 2.5, 0, 0.5)]) ?? "", /cells reachable, none 8 across from here/);
});

test("z1n-s5's pillar through shutInBy: a way (the line's verdict was a pocket of 1)", () => {
  assert.equal(shutInBy(botOver(pillar(), [0.5, 6, 0.5]), [hostile("zombie", 1.3, 5.7, 0.4)]), null);
});
