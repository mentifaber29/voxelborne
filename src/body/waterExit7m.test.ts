// Round 7m (z1t-s3: a frozen sea, an iceberg two over the water, a boat carried and never used): the
// boat's physics on the water, its way over the surface, where it is set and where the bot gets out; the
// step set against a bank two high; the flight's land not behind a wall too high to climb.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { BOAT_HEIGHT, boatMedium, boatTick, yawToward, NO_INPUT, type BoatState, type BoatWorld } from "./boatPhysics";
import { boatFits, boatRoute, boatSpot, landingBeside, waterTopNear } from "./boatWater";
import { stepBlock, stepToPlace } from "./swim";
import { landNear } from "./waterThreats";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */

type World = (p: Vec3) => Block | null;
const cache = new Map<string, Block>();
function make(name: string): Block {
  let b = cache.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    cache.set(name, b);
  }
  return b;
}
const at = (name: string, p: Vec3): Block => Object.assign(Object.create(Object.getPrototypeOf(make(name))), make(name), { position: p.clone() }) as Block;

/** The sea: stone to 50, water to its top cell at 62, air over it; `land` the blocks put in it. */
function sea(land: (x: number, y: number, z: number) => string | null = () => null): World {
  return (p) => {
    const put = land(p.x, p.y, p.z);
    if (put) return at(put, p);
    return p.y <= 50 ? at("stone", p) : p.y <= 62 ? at("water", p) : at("air", p);
  };
}

/** The boat's world over a block lookup (the water's surface by the game's fluid height). */
function boatWorldOf(world: World): BoatWorld {
  return (x, y, z) => {
    const b = world(new Vec3(x, y, z));
    if (!b) return null;
    const shapes = (b as unknown as { shapes?: number[][] }).shapes ?? [];
    const water = b.name === "water" ? (world(new Vec3(x, y + 1, z))?.name === "water" ? 1 : 8 / 9) : 0;
    return { name: b.name, shapes, friction: b.name.includes("ice") ? 0.98 : 0.6, speedScale: 1, ...(water ? { water, source: true } : {}) };
  };
}

test("the boat on still water: set at the surface it settles 0.35 under it, floats at 0.65 of its height under the surface, and makes 0.4 a tick forward (8 blocks a second)", () => {
  const w = boatWorldOf(sea());
  const surface = 62 + 8 / 9;
  // As the server sets it: at the point its ray met the surface, falling a tick, then set at the top.
  let s: BoatState = { x: 0.5, y: surface, z: 0.5, vx: 0, vy: 0, vz: 0, yaw: 0, turnRate: 0, onGround: false, status: "in_air" };
  s = boatTick(s, NO_INPUT, w);
  assert.equal(s.status, "in_air");
  s = boatTick(s, NO_INPUT, w);
  assert.equal(s.status, "in_water");
  assert.ok(Math.abs(s.y - (63 - BOAT_HEIGHT + 0.101)) < 1e-6, `set at ${s.y}`);
  for (let i = 0; i < 200; i++) s = boatTick(s, NO_INPUT, w);
  assert.ok(Math.abs(s.y - (surface - 0.65 * BOAT_HEIGHT)) < 0.01, `floats at ${s.y}`);
  assert.equal(boatMedium(w, s.x, s.y, s.z)?.status, "in_water");
  // Forward along +x (yaw -90: east).
  s = { ...s, yaw: yawToward(1, 0) };
  for (let i = 0; i < 120; i++) s = boatTick(s, { ...NO_INPUT, forward: true }, w);
  assert.ok(Math.abs(Math.hypot(s.vx, s.vz) - 0.4) < 0.005, `speed ${Math.hypot(s.vx, s.vz)}`);
  assert.ok(Math.abs(s.vz) < 1e-6 && s.vx > 0, "east");
  assert.ok(Math.abs(s.y - (surface - 0.65 * BOAT_HEIGHT)) < 0.01, `still afloat at ${s.y}`);
  // Let go: it coasts nine times its speed (0.9 kept a tick).
  const x0 = s.x;
  const v0 = s.vx;
  for (let i = 0; i < 200; i++) s = boatTick(s, NO_INPUT, w);
  assert.ok(Math.abs(s.x - x0 - v0 * 9) < 0.05, `coasted ${s.x - x0}`);
});

test("the boat against a block on the water stops there, its box at the block's face", () => {
  // A wall of packed ice at x 10, y 51..64.
  const w = boatWorldOf(sea((x, y) => (x === 10 && y > 50 && y <= 64 ? "packed_ice" : null)));
  let s: BoatState = { x: 4.5, y: 62.52, z: 0.5, vx: 0, vy: 0, vz: 0, yaw: yawToward(1, 0), turnRate: 0, onGround: false, status: "in_water" };
  for (let i = 0; i < 100; i++) s = boatTick(s, { ...NO_INPUT, forward: true }, w);
  assert.ok(Math.abs(s.x + 1.375 / 2 - 10) < 1e-6, `stopped at ${s.x}`);
  assert.equal(s.vx, 0);
});

test("the way over the water: through a gap of 3 in an iceberg wall, not through one of 2 (the boat is 1.375 wide); round it where the wall ends", () => {
  // A wall of packed ice at x 20 from z -30 to 30, a gap at z 4..6 (3 wide) or z 4..5 (2 wide).
  const wall = (gap: number[]) => sea((x, y, z) => (x === 20 && y > 50 && y <= 64 && Math.abs(z) <= 30 && !gap.includes(z) ? "packed_ice" : null));
  const through = boatRoute(wall([4, 5, 6]), { x: 0.5, z: 0.5 }, { x: 40.5, z: 0.5 }, 62);
  assert.ok(through?.reached, JSON.stringify(through?.left));
  assert.ok(through!.cells.some((c) => Math.floor(c.x) === 20 && Math.floor(c.z) === 5), "through the gap's middle");
  const narrow = boatRoute(wall([4, 5]), { x: 0.5, z: 0.5 }, { x: 40.5, z: 0.5 }, 62);
  assert.ok(narrow?.reached, "round the wall's end");
  assert.ok(!narrow!.cells.some((c) => Math.floor(c.x) === 20 && Math.abs(c.z) <= 30), "not through the 2-wide gap");
  assert.ok(narrow!.cells.some((c) => Math.abs(c.z) > 30), "round its end");
  // Nothing fits at the start (a 1-wide channel): no way.
  const channel = sea((x, y, z) => (y > 50 && y <= 64 && z !== 0 ? "stone" : null));
  assert.equal(boatRoute(channel, { x: 0.5, z: 0.5 }, { x: 40.5, z: 0.5 }, 62), null);
  // No bubble column under the box.
  const bubbles: World = (p) => (p.x === 6 && p.z === 0 && p.y > 50 && p.y <= 62 ? at("bubble_column", p) : sea()(p));
  assert.equal(boatFits(bubbles, 5, 0, 62), false);
  assert.equal(boatFits(bubbles, 8, 0, 62), true);
});

test("the way to land: to the water beside it (the target on land is not reached), where the bot gets out: the bank level with the water first", () => {
  // Land of stone east of x 30: its top at 62 (feet at 63, level with the water) for z < 0, at 63 (one high) for z >= 0.
  const coast = sea((x, y, z) => (x >= 30 && y > 50 && y <= (z < 0 ? 62 : 63) ? "stone" : null));
  const r = boatRoute(coast, { x: 0.5, z: 0.5 }, { x: 33.5, z: 0.5 }, 62);
  // The boat's middle no nearer the land than 1.5 cells (its box reaches into the cells beside): 28.5.
  assert.ok(r && !r.reached && r.left <= 5.5, JSON.stringify(r?.left));
  const end = r!.cells[r!.cells.length - 1];
  assert.ok(end.x < 30 && end.x > 27, `the way ends in the water by the land: ${end.x}`);
  const landing = landingBeside(coast, end, 62, { x: 33.5, z: 0.5 });
  assert.ok(landing, "a landing");
  assert.equal(landing!.y, 63, "level with the water (the dismount sets the rider on it)");
  assert.equal(landing!.x, 30);
  // Only the bank one high: that.
  const high = sea((x, y) => (x >= 30 && y > 50 && y <= 63 ? "stone" : null));
  assert.equal(landingBeside(high, end, 62, { x: 33.5, z: 0.5 })?.y, 64);
});

test("where the boat is set: on open water 1.3 to 3.2 off, toward the way, in reach and sight from the eyes over the surface; the water's top found from the shore too", () => {
  const w = sea((x, y) => (x <= -1 && y > 50 && y <= 63 ? "stone" : null));
  const feet = new Vec3(0.5, 62.4, 0.5);
  const eye = feet.offset(0, 1.62, 0);
  const spot = boatSpot(w, eye, feet, 62, { x: 20, z: 0.5 }, () => true);
  assert.ok(spot, "a spot");
  assert.ok(spot!.x > 1.5 && Math.abs(spot!.y - (62 + 8 / 9)) < 1e-6, JSON.stringify(spot));
  // Eyes under the surface: none (the server's ray would meet the water at the eyes).
  assert.equal(boatSpot(w, new Vec3(0.5, 62.5, 0.5), new Vec3(0.5, 60.9, 0.5), 62, { x: 20, z: 0.5 }, () => true), null);
  assert.equal(waterTopNear(w, feet), 62);
  assert.equal(waterTopNear(w, new Vec3(-1.5, 64, 0.5)), 62, "from the shore one high");
});

test("7m step: from the water's top cell (the swim climbs out only onto land level with the water): one block against a bank one over it, a stair of two against one two over (z1t-s3's iceberg); none at a bank level with the water", () => {
  const from = { x: 0.5, y: 62.3, z: 0.5 };
  // An iceberg of packed ice from x 3 east, its top at 64: the stand at 65, two over the water's top cell's top (63).
  const berg = sea((x, y) => (x >= 3 && y > 50 && y <= 64 ? "packed_ice" : null));
  const stair = stepToPlace(berg, from, { x: 5.5, y: 65, z: 0.5 }, 62, () => true);
  assert.ok(stair, "a stair");
  assert.equal(stair!.cells.length, 2, JSON.stringify(stair));
  assert.deepEqual([stair!.cells[0].x, stair!.cells[0].y], [2, 62], "the first in the water's top cell beside the bank");
  assert.deepEqual([stair!.cells[1].x, stair!.cells[1].y, Math.abs(stair!.cells[1].z - stair!.cells[0].z)], [2, 63, 1], "the second one higher beside it along the bank");
  assert.deepEqual([stair!.stand.x, stair!.stand.y, stair!.stand.z], [3, 65, stair!.cells[1].z]);
  assert.ok(stair!.water.x !== 2 || (stair!.water.z !== stair!.cells[0].z && stair!.water.z !== stair!.cells[1].z), "not from under a block's cell");
  assert.equal(stair!.water.y, 62);
  // Not where a face is out of sight.
  assert.equal(stepToPlace(berg, from, { x: 5.5, y: 65, z: 0.5 }, 62, () => false), null);
  // A bank one over the water (its top at 63, the stand 64): one block in the water beside it.
  const one = sea((x, y) => (x >= 3 && y > 50 && y <= 63 ? "packed_ice" : null));
  const step = stepToPlace(one, from, { x: 5.5, y: 64, z: 0.5 }, 62, () => true);
  assert.ok(step && step.cells.length === 1, JSON.stringify(step));
  assert.deepEqual([step!.cells[0].x, step!.cells[0].y, step!.stand.x, step!.stand.y], [2, 62, 3, 64]);
  // A bank level with the water: the swim climbs it, no step.
  const level = sea((x, y) => (x >= 3 && y > 50 && y <= 62 ? "packed_ice" : null));
  assert.equal(stepToPlace(level, from, { x: 5.5, y: 63, z: 0.5 }, 62, () => true), null);
  // The block: the pillar's first, then planks, never the crafting table.
  const bot = (names: string[]) => ({ inventory: { items: () => names.map((name) => ({ name })) } }) as never;
  assert.equal(stepBlock(bot(["crafting_table", "spruce_planks", "dirt"]), ["cobblestone", "dirt"]), "dirt");
  assert.equal(stepBlock(bot(["crafting_table", "spruce_log", "spruce_planks"]), ["cobblestone", "dirt"]), "spruce_planks");
  assert.equal(stepBlock(bot(["crafting_table", "spruce_boat"]), ["cobblestone", "dirt"]), null);
});

test("7m land from the water: none behind a wall two high (z1t-s3's iceberg); with a block for a step the wall itself", () => {
  // An iceberg: a wall two high at x 3..4 (top 64), lower behind it at x 5..7 (top 63), over all of z.
  const berg = sea((x, y) => (x >= 3 && x <= 4 && y > 50 && y <= 64 ? "packed_ice" : x >= 5 && x <= 7 && y > 50 && y <= 63 ? "packed_ice" : null));
  const from = { x: 0.5, y: 62.3, z: 0.5 };
  // Before 7m the cell behind the wall (one over the water's top) was taken, the way over the wall counted as land.
  assert.equal(landNear(berg, from, 62, []), null, "no land the bot gets onto");
  const stepped = landNear(berg, from, 62, [], 28, { step: true });
  assert.ok(stepped, "with a step");
  assert.equal(stepped!.step, true);
  assert.ok(stepped!.at.x >= 3, JSON.stringify(stepped));
  // A low bank beside: that, no step.
  const low = sea((x, y, z) => (x >= 3 && y > 50 && y <= (z >= 2 ? 63 : 64) ? "packed_ice" : null));
  const pick = landNear(low, from, 62, [], 28, { step: true });
  assert.ok(pick && !pick.step, JSON.stringify(pick));
});
