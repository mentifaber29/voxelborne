// Round 12w (docs/phases/12w.md): the way down the column under the feet before a ghast's fireball is hit back on a stand a
// burst takes (ghastColumn.ts), read on z11u-s1's perch (the fixture 12w-z11u-s1-perch, the two cells the last burst took
// netherrack again) and on small built places; and the death's straight leg east, the "lava bridge of 1" the walk refused.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { columnDownWhy, onTheBallsLine } from "./ghastColumn";
import { unsafeDrop } from "./fightEdge";
import { readSite, siteLookup } from "./testing/siteFixture";
import { forTests } from "./walkLegs";

type Info = { name: string; boundingBox: string; hardness?: number | null } | null;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const registry = require("prismarine-registry")("1.21.11") as { blocksByName: Record<string, { resistance?: number } | undefined> };
/** The blocks' blast resistance, as the bot's registry has it (blastFloor.ts resistanceOf). */
const R = (name: string): number => registry.blocksByName[name]?.resistance ?? 0;
type Lookup = (p: Vec3) => Info;

const NETHERRACK = { name: "netherrack", boundingBox: "block", hardness: 0.4 };
const AIR = { name: "air", boundingBox: "empty", hardness: 0 };

/** The perch as before the last burst: the fixture as read at the death and its two taken cells netherrack. */
function perch(): Lookup {
  const base = siteLookup(readSite("12w-z11u-s1-perch")) as unknown as Lookup;
  const taken = new Set(["-1024,74,264", "-1024,74,265"]);
  return (p) => (taken.has(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`) ? NETHERRACK : base(p));
}

/** A built place: the cells given (x,y,z → block), air elsewhere within 30 of the origin, unloaded past it. */
function built(cells: Record<string, Info>): Lookup {
  return (p) => {
    const k = `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
    if (k in cells) return cells[k];
    return Math.abs(p.x) <= 30 && Math.abs(p.z) <= 30 && p.y >= -40 && p.y <= 120 ? AIR : null;
  };
}

/** A pillar of `block` from y 1 up to `top` at (0, 0), on a floor of netherrack 7 by 7 at y 0. */
function pillar(top: number, block: Info = NETHERRACK, floorY = 0): Record<string, Info> {
  const cells: Record<string, Info> = {};
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) cells[`${x},${floorY},${z}`] = NETHERRACK;
  for (let y = floorY + 1; y <= top; y++) cells[`0,${y},0`] = block;
  return cells;
}

test("12w the place: the perch's top and every stand down its pillar to y 59 have the way down the column; not to its last block over the void", () => {
  const lookup = perch();
  const top = columnDownWhy(lookup, new Vec3(-1024, 75, 265), 14, R);
  assert.ok(top, "the perch's top");
  assert.match(top, /a drop of 20 or more \(or onto lava\) beside the feet, the netherrack under them over netherrack/);
  for (let y = 74; y >= 59; y--) assert.ok(columnDownWhy(lookup, new Vec3(-1024, y, 265), 14, R), `feet at y ${y}`);
  // At y 58 the stand a block down would be on the pillar's last block (-1024, 56, 265), one layer over the void down to the
  // lava sea beside the slope's edge: not dug (the slope's cell (-1024, 57, 264) is a step down north of the stand at 58).
  assert.equal(columnDownWhy(lookup, new Vec3(-1024, 58, 265), 14, R), null);
  assert.equal(lookup(new Vec3(-1024, 56, 264))?.name, "netherrack");
  assert.equal(lookup(new Vec3(-1024, 57, 264))?.boundingBox, "empty");
  // At y 57 no landing one down at all.
  assert.equal(columnDownWhy(lookup, new Vec3(-1024, 57, 265), 14, R), null);
  // The ledge's cell beside (its floor (-1024, 74, 264) one of the bot's own blocks over the air): no column.
  assert.equal(columnDownWhy(lookup, new Vec3(-1024, 75, 264), 14, R), null);
});

test("12w the place: the straight leg east from the perch is a bridge into the air over the lava sea, not a way off it", () => {
  const lookup = perch() as never;
  const feet = new Vec3(-1024, 75, 265);
  // The run's: no block a bridge takes carried (18 oak planks), so one cell at most; its far end the open air.
  const one = forTests.straightWay(lookup, feet, new Vec3(1, 0, 0), 11, 1);
  assert.equal(one.kind, "bridge");
  if (one.kind !== "bridge") return;
  assert.deepEqual([one.gap.length, one.gap.far.x, one.gap.far.y, one.gap.far.z], [1, -1023, 75, 265]);
  // With blocks enough: 11 cells to the model's goal, itself in the air; every column under the way open down to the lava sea.
  const all = forTests.straightWay(lookup, feet, new Vec3(1, 0, 0), 11, 32);
  assert.equal(all.kind, "bridge");
  if (all.kind !== "bridge") return;
  assert.deepEqual([all.gap.length, all.gap.far.x], [11, -1013]);
  const base = perch();
  for (let x = -1023; x <= -1013; x++) {
    let y = 74;
    while (/air$/.test(base(new Vec3(x, y, 265))?.name ?? "")) y--;
    assert.equal(base(new Vec3(x, y, 265))?.name, "lava", `the column at x ${x}`);
    assert.ok(y <= 31, `the lava sea's top at x ${x}`);
  }
});

test("12w columnDownWhy: a pillar's top over a drop the health does not outlive; one it outlives is no reason", () => {
  // 20 up: a drop of 20 beside the top.
  assert.ok(columnDownWhy(built(pillar(20)), new Vec3(0, 21, 0), 20, R));
  // 6 up: a drop of 6 beside, outlived at 20 (unsafeDrop 18), not at 8 (unsafeDrop 6).
  assert.equal(unsafeDrop(20), 18);
  assert.equal(columnDownWhy(built(pillar(6)), new Vec3(0, 7, 0), 20, R), null);
  assert.ok(columnDownWhy(built(pillar(6)), new Vec3(0, 7, 0), 8, R));
  // The pillar's lowest block on its floor: the landing under it is the floor.
  assert.ok(columnDownWhy(built(pillar(20)), new Vec3(0, 2, 0), 5, R) === null, "a drop of 1 beside");
});

test("12w columnDownWhy: no column, no dig: a block over the air, bedrock, lava or water by the cell", () => {
  // A one-block-thick bridge over the air: nothing one down to land on.
  const bridge: Record<string, Info> = {};
  for (let x = -5; x <= 5; x++) bridge[`${x},20,0`] = NETHERRACK;
  assert.equal(columnDownWhy(built(bridge), new Vec3(0, 21, 0), 20, R), null);
  // Bedrock under the feet.
  const rock = pillar(20);
  rock["0,20,0"] = { name: "bedrock", boundingBox: "block", hardness: null };
  assert.equal(columnDownWhy(built(rock), new Vec3(0, 21, 0), 20, R), null);
  // Lava beside the floor's cell (it runs into the cell the body drops into); water beside the feet.
  const lava = pillar(20);
  lava["1,20,0"] = { name: "lava", boundingBox: "empty", hardness: 100 };
  assert.equal(columnDownWhy(built(lava), new Vec3(0, 21, 0), 20, R), null);
  const water = pillar(20);
  water["0,21,1"] = { name: "water", boundingBox: "empty", hardness: 100 };
  assert.equal(columnDownWhy(built(water), new Vec3(0, 21, 0), 20, R), null);
});

test("12w columnDownWhy: no dig onto one layer over the lava or down beside it (ghastSand10h's bridge: a block over the model's soul sand over the lava sea)", () => {
  // A bridge's last block (netherrack at y 39) on one layer of soul sand (y 38) over the air, the lava sea's top at y 31:
  // the stand a block down would be the soul sand alone over the lava.
  const cells: Record<string, Info> = {};
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) for (let y = 25; y <= 31; y++) cells[`${x},${y},${z}`] = { name: "lava", boundingBox: "empty", hardness: 100 };
  cells["0,39,0"] = NETHERRACK;
  cells["0,38,0"] = { name: "soul_sand", boundingBox: "block", hardness: 0.5 };
  assert.equal(columnDownWhy(built(cells), new Vec3(0, 40, 0), 20, R), null);
  // With a second block under the soul sand (two layers there): the way down.
  cells["0,37,0"] = NETHERRACK;
  assert.ok(columnDownWhy(built(cells), new Vec3(0, 40, 0), 20, R));
  // A shore column by the lava sea (its top 3 over the lava's): the stand a block down has lava beside its floor's level.
  const shore: Record<string, Info> = {};
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) for (let y = 25; y <= 31; y++) shore[`${x},${y},${z}`] = { name: "lava", boundingBox: "empty", hardness: 100 };
  for (let y = 25; y <= 33; y++) shore[`0,${y},0`] = NETHERRACK;
  assert.ok(columnDownWhy(built(shore), new Vec3(0, 34, 0), 20, R), "its top: lava 2 under the stand a block down's floor, not beside");
  assert.equal(columnDownWhy(built(shore), new Vec3(0, 33, 0), 20, R), null);
});

test("12w columnDownWhy: a ridge one block wide: one dig in, its sides at the feet are walls and the stand no longer a deadly one", () => {
  // A ridge along x, 1 wide at its top (y 20), 3 wide under it (y 19 and down to the floor at 0).
  const ridge: Record<string, Info> = {};
  for (let x = -6; x <= 6; x++) {
    ridge[`${x},20,0`] = NETHERRACK;
    for (let y = 1; y <= 19; y++) for (const z of [-1, 0, 1]) ridge[`${x},${y},${z}`] = NETHERRACK;
  }
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) ridge[`${x},0,${z}`] = NETHERRACK;
  // On its top: the drop beside is 20 on both sides... of the top block only one down: 1 (onto the wider part). Not deadly.
  assert.equal(columnDownWhy(built(ridge), new Vec3(0, 21, 0), 20, R), null);
  // A ridge 1 wide all the way down: deadly on top; one dig in, the feet's cell has the ridge at its east and west, which
  // deepestDropBeside (and burstTakesTheStand with it) reads as no edge: the way down ends there, the hit back after it.
  const thin: Record<string, Info> = {};
  for (let x = -6; x <= 6; x++) for (let y = 1; y <= 20; y++) thin[`${x},${y},0`] = NETHERRACK;
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) thin[`${x},0,${z}`] = NETHERRACK;
  assert.ok(columnDownWhy(built(thin), new Vec3(0, 21, 0), 20, R));
  thin["0,20,0"] = AIR;
  assert.equal(columnDownWhy(built(thin), new Vec3(0, 20, 0), 20, R), null);
  // In a pit dug into a wide top (rock on all four sides at the feet): no drop beside, no reason.
  const pit = pillar(0);
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = 1; y <= 20; y++) pit[`${x},${y},${z}`] = NETHERRACK;
  pit["0,20,0"] = AIR;
  assert.equal(columnDownWhy(built(pit), new Vec3(0, 20, 0), 20, R), null);
});

test("12w onTheBallsLine: after the way down the ball is hit back only while its line still passes the body", () => {
  const line = (from: Vec3, to: Vec3): Vec3 => to.minus(from).normalize();
  // The perch: the run's last ball from the ghast 33 under it, aimed at the body's middle on the top; 17 down it passes 3 or more off.
  const below = new Vec3(-1048.4, 44.8, 274.8);
  const top = new Vec3(-1023.5, 75.9, 265.3);
  assert.equal(onTheBallsLine(below, line(below, top), top), true);
  assert.equal(onTheBallsLine(below, line(below, top), top.offset(0, -17, 0)), false);
  // The final drill's base rep: a ball from 28 over and 20 across, aimed at the body on a ledge at y 44; dug 2 down, still on it.
  const above = new Vec3(-1054, 72.6, 270);
  const ledge = new Vec3(-1034.4, 44.9, 264.5);
  assert.equal(onTheBallsLine(above, line(above, ledge), ledge.offset(0, -2, 0)), true);
  // A body behind the ball (it has passed): not on its way.
  assert.equal(onTheBallsLine(ledge.offset(0, -4, 0), line(above, ledge), ledge), false);
});

