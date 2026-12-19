// Round 19c (docs/phases/19c.md): the pure decisions of z19c-s3's fix (caveFlight.ts). Held by the cave lock and hurt several
// times (breakOff.ts hurtsIn: the health's falls), into the rock (caveDigInWanted, caveNookPlan) with the quickest pickaxe carried
// (endermanGroup.ts quickestTool) and walled behind; the open flight's refuge under the lock never lower than the feet, the
// higher first (reflexes.ts pickRefuge's `upFrom`). The place: the fixture 19c-z19c-s3-cave (the open cave and the side passage
// the bot died in, read offline from the death world).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { CAVE_DIG_HITS, CAVE_NOOK_DIG_MS, CAVE_NOOK_WALK, CAVE_UP_SCORE, caveDigInWanted, caveFlightKnobs, caveNookPlan } from "./caveFlight";
import { hurtsIn } from "./breakOff";
import { quickestTool } from "./endermanGroup";
import { pickRefuge } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string };
const STONE: Cell = { name: "stone", boundingBox: "block" };
const AIR: Cell = { name: "air", boundingBox: "empty" };

/** A world of stone with the cells `open` dug out (air) and `set` as given. */
function world(open: Array<[number, number, number]>, set: Array<[number, number, number, Cell]> = []): (x: number, y: number, z: number) => Cell {
  const cells = new Map<string, Cell>();
  for (const [x, y, z] of open) cells.set(`${x},${y},${z}`, AIR);
  for (const [x, y, z, c] of set) cells.set(`${x},${y},${z}`, c);
  return (x, y, z) => cells.get(`${x},${y},${z}`) ?? STONE;
}

/** A corridor along x at y 0..1 from x -6 to 6 (z 0), the feet at the origin: its ends beyond the walk to a nook's mouth. */
const CORRIDOR: Array<[number, number, number]> = [];
for (let x = -6; x <= 6; x++) CORRIDOR.push([x, 0, 0], [x, 1, 0]);
const quick = (): number => 400;

test("19c: the knobs are on by default (the owner's word)", () => {
  assert.equal(caveFlightKnobs.up, true);
  assert.equal(caveFlightKnobs.digIn, true);
});

test("19c4: the watch's walls where it stands stay on by default (main's; CAVE19C4_STILL=off is the measure's other arm, docs/phases/19c4.md)", () => {
  assert.equal(caveFlightKnobs.stillWalls, true);
});

test("19c: dug in only when hurt several times (\"already taken damage several times\")", () => {
  assert.equal(CAVE_DIG_HITS, 2);
  assert.equal(caveDigInWanted(0), false);
  assert.equal(caveDigInWanted(1), false);
  assert.equal(caveDigInWanted(2), true);
  assert.equal(caveDigInWanted(5), true);
});

test("19c: in a corridor the nook goes into the rock beside the feet, two digs, the side away from the mob, never down", () => {
  const nook = caveNookPlan(world(CORRIDOR), { x: 0, y: 0, z: 0 }, [{ x: 0.5, y: 0, z: 2.5 }], quick);
  assert.ok(nook);
  assert.equal(nook.steps, 0);
  assert.deepEqual(nook.from, { x: 0, y: 0, z: 0 });
  assert.equal(nook.plan.down, 0);
  assert.deepEqual(nook.plan.stand, { x: 0, y: 0, z: -1 }, "the side away from the mob (it stands south, at z 2.5 in the rock's place: a stand-in)");
  assert.deepEqual(nook.plan.digs, [{ x: 0, y: 1, z: -1 }, { x: 0, y: 0, z: -1 }], "the head's cell first, then the feet's");
});

test("19c: no nook where the rock falls, runs with water, takes too long to dig or holds a mob", () => {
  const feet = { x: 0, y: 0, z: 0 };
  // Only the cells beside the feet (z ±1) are offered: the corridor's own ends are open to the rest of it.
  const gravelRoofs = world(CORRIDOR, [[0, 2, -1, { name: "gravel", boundingBox: "block" }], [0, 2, 1, { name: "gravel", boundingBox: "block" }]]);
  const nook = caveNookPlan(gravelRoofs, feet, [], quick);
  assert.ok(nook && !(nook.plan.stand.x === 0 && Math.abs(nook.plan.stand.z) === 1 && nook.steps === 0), "not under gravel");
  const wet = world(CORRIDOR, [[0, 0, -2, { name: "water", boundingBox: "empty" }], [0, 1, 2, { name: "water", boundingBox: "empty" }]]);
  const notWet = caveNookPlan(wet, feet, [], quick);
  assert.ok(notWet && notWet.steps > 0, "not beside water: a step along the corridor first");
  assert.equal(caveNookPlan(world(CORRIDOR), feet, [], () => 7500), null, "stone by hand (7.5 s) never");
  assert.ok(caveNookPlan(world(CORRIDOR), feet, [], () => CAVE_NOOK_DIG_MS), "a dig of CAVE_NOOK_DIG_MS is in");
  assert.equal(caveNookPlan(world(CORRIDOR), feet, [], () => CAVE_NOOK_DIG_MS + 1), null, "one longer is not, anywhere in the walk");
  const held = caveNookPlan(world([[0, 0, 0], [0, 1, 0], [0, 0, -1], [0, 1, -1]]), feet, [{ x: 0.5, y: 0, z: -0.5 }], quick);
  assert.ok(held === null || !(held.plan.stand.z === -1 && held.plan.stand.x === 0), "not into a cell a mob stands in");
});

test("19c: never down: no nook a step down, none under a shaft", () => {
  // The feet at the origin, a step down east to (1, -1, 0) with rock beside it a nook could go into; gravel over the cells
  // beside the feet (no nook there).
  const open: Array<[number, number, number]> = [[0, 0, 0], [0, 1, 0], [1, -1, 0], [1, 0, 0], [1, 1, 0]];
  const gravel = { name: "gravel", boundingBox: "block" };
  const lookup = world(open, [[0, 2, -1, gravel], [0, 2, 1, gravel], [-1, 2, 0, gravel]]);
  assert.equal(caveNookPlan(lookup, { x: 0, y: 0, z: 0 }, [], quick), null);
  // The same with the step level: that cell is a nook already (rock on its three other sides and over it), nothing to dig.
  const level = caveNookPlan(world([[0, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 0]], [[0, 2, -1, gravel], [0, 2, 1, gravel], [-1, 2, 0, gravel]]), { x: 0, y: 0, z: 0 }, [], quick);
  assert.ok(level);
  assert.equal(level.steps, 0);
  assert.deepEqual(level.plan.stand, { x: 1, y: 0, z: 0 });
  assert.equal(level.plan.digs.length, 0);
});

test("19c: z19c-s3's junction: no rock beside the feet; the nook two steps west, dug into the wall at (-8588, 30, -19187)", () => {
  const look = siteLookup(readSite("19c-z19c-s3-cave"));
  const lookup = (x: number, y: number, z: number) => look(new Vec3(x, y, z));
  const digMs = (c: { x: number; y: number; z: number }): number => (lookup(c.x, c.y, c.z)?.boundingBox === "block" ? 400 : 0);
  const feet = { x: -8585, y: 30, z: -19187 };
  // The run's zombies at the held flights (0.5 and 0.8 off).
  const mobs = [{ x: -8585.1, y: 30, z: -19185.9 }, { x: -8585.6, y: 30, z: -19186.9 }];
  const solid = (dx: number, dy: number, dz: number): boolean => lookup(feet.x + dx, feet.y + dy, feet.z + dz)?.boundingBox === "block";
  assert.equal([[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => solid(dx, 0, dz) && solid(dx, 1, dz)).length, 0, "no side of rock at the feet and the head");
  const nook = caveNookPlan(lookup, feet, mobs, digMs);
  assert.ok(nook);
  assert.ok(nook.steps <= CAVE_NOOK_WALK);
  assert.deepEqual(nook.from, { x: -8587, y: 30, z: -19187 });
  assert.deepEqual(nook.plan.stand, { x: -8588, y: 30, z: -19187 });
  assert.equal(nook.plan.digs.length, 2);
  // In it, the rock all round but the mouth, and over the head.
  const s = nook.plan.stand;
  for (const [dx, dz] of [[-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1]) assert.equal(lookup(s.x + dx, s.y + dy, s.z + dz)?.boundingBox, "block");
  assert.equal(lookup(s.x, s.y + 2, s.z)?.boundingBox, "block");
});

test("19c: the open flight's pick under the lock: no refuge lower than the feet, the higher first; the line's pick without", () => {
  const start = { x: 0.5, z: 0.5 };
  const group = [{ position: { x: 0.5, z: -2.5 } }];
  const level = { x: 0, y: 10, z: 12, steps: 12 };
  const lower = { x: 0, y: 7, z: 14, steps: 14 };
  const higher = { x: 3, y: 13, z: 10, steps: 14 };
  // The line: the safest soonest (the lower one is the farthest from the mob).
  const line = pickRefuge([level, lower, higher], start, group);
  assert.deepEqual(line && { x: line.x, y: line.y, z: line.z }, { x: 0, y: 7, z: 14 });
  const up = pickRefuge([level, lower, higher], start, group, new Set(), undefined, undefined, undefined, 10);
  assert.deepEqual(up && { x: up.x, y: up.y, z: up.z }, { x: 3, y: 13, z: 10 }, `3 up is worth ${3 * CAVE_UP_SCORE} more`);
  const onlyLower = pickRefuge([lower], start, group, new Set(), undefined, undefined, undefined, 10);
  assert.equal(onlyLower, null, "never down: held");
  const levelOnly = pickRefuge([level, lower], start, group, new Set(), undefined, undefined, undefined, 10);
  assert.deepEqual(levelOnly && { x: levelOnly.x, y: levelOnly.y, z: levelOnly.z }, { x: 0, y: 10, z: 12 });
});

test("19c: the hurts counted as the health's falls of 1 or more within the window (the blows taken with the shield in use count)", () => {
  const now = 100_000;
  const falls = [
    { t: now - 20_000, d: 2 },
    { t: now - 9_000, d: 2 },
    { t: now - 4_000, d: 0.5 },
    { t: now - 1_000, d: 2.1 }
  ];
  assert.equal(hurtsIn(falls, 15_000, now), 2, "the one 20 s ago is out, the half a heart is no blow");
  assert.equal(hurtsIn(falls, 30_000, now), 3);
  assert.equal(hurtsIn(falls, 15_000, now, 0.5), 3);
  assert.equal(hurtsIn([], 15_000, now), 0);
});

test("19c: the nook's digs with the quickest pickaxe carried: the iron one over the spared wooden one on stone; none quicker than the hand on air", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const registry = require("prismarine-registry")("1.21.11");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Block = require("prismarine-block")(registry);
  const stone = Block.fromStateId(registry.blocksByName.stone.defaultState, 0);
  const item = (name: string) => ({ name, type: registry.itemsByName[name].id });
  const bot = { entity: { effects: {} }, inventory: { items: () => [item("cobblestone"), item("wooden_pickaxe"), item("stone_sword"), item("iron_pickaxe")] } } as never;
  assert.equal(quickestTool(bot, stone), "iron_pickaxe");
  const noIron = { entity: { effects: {} }, inventory: { items: () => [item("cobblestone"), item("wooden_pickaxe")] } } as never;
  assert.equal(quickestTool(noIron, stone), "wooden_pickaxe");
});
