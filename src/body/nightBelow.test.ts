import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { AT_HAND, LOOP_FLIGHTS, LOOP_MS, MAX_SEAL_CELLS, SHAFT_DEPTH, judgeGoBelow, nightFlights, noteNightFlights, sealCells, shaftSpots, watchNightFlights, type GoBelowState } from "./nightBelow";

const NOW = 1_795_000_000_000;
const S = 1000;

/** z1t-s2's flights from 51.81 to 53.93 min (the first three within 0.7 min), as seconds before the fourth (52.82). */
const Z1T_FLIGHTS = [51.81, 52.1, 52.51].map((m) => NOW - (52.82 - m) * 60_000);

const base: GoBelowState = { night: true, sealed: false, flights: Z1T_FLIGHTS, now: NOW, quietUntil: 0, pickaxe: true, hostiles: [{ name: "zombie", distance: 9 }] };

test("7q: three flights in three minutes at night at the surface: the way below", () => {
  assert.match(judgeGoBelow(base) ?? "", /^3 flights in 1 min at night at the surface, the mobs back after each: the surface is no place to work tonight; a shaft down, a block over the head/);
  assert.equal(judgeGoBelow({ ...base, flights: Z1T_FLIGHTS.slice(1) }), null, "two flights");
  assert.equal(judgeGoBelow({ ...base, flights: [NOW - LOOP_MS - 1, ...Z1T_FLIGHTS.slice(1)] }), null, "one of them too long ago");
  assert.equal(LOOP_FLIGHTS, 3);
  assert.ok(judgeGoBelow({ ...base, hostiles: [] }), "nothing near: at once");
});

test("7q: not by day, not sealed, not without a pickaxe, not with a mob at hand, not while quiet", () => {
  assert.equal(judgeGoBelow({ ...base, night: false }), null, "by day or below ground");
  assert.equal(judgeGoBelow({ ...base, sealed: true }), null);
  assert.equal(judgeGoBelow({ ...base, pickaxe: false }), null, "no pickaxe: the flights as before");
  assert.equal(judgeGoBelow({ ...base, hostiles: [{ name: "zombie", distance: AT_HAND }] }), null, "a zombie at hand: the fight or the flight first");
  assert.equal(judgeGoBelow({ ...base, quietUntil: NOW + 1 }), null, "after one that did not get below");
});

type Cells = Record<string, string>;

/** Stone below y 64, air above, and the named cells. */
function world(cells: Cells): (x: number, y: number, z: number) => { name: string; boundingBox: string } {
  return (x, y, z) => {
    const name = cells[`${x},${y},${z}`] ?? (y < 64 ? "stone" : "air");
    return { name, boundingBox: /^(air|water|lava|short_grass)$/.test(name) ? "empty" : "block" };
  };
}

/** A digDown stair north from (0, 64, 0): step i at (0, 64 - i, -i), its feet, head and the cell over the head open. */
function stair(steps: number): Cells {
  const cells: Cells = {};
  for (let i = 1; i <= steps; i++) for (let dy = 0; dy <= 2; dy++) cells[`0,${64 - i + dy},${-i}`] = "air";
  return cells;
}

test("7q: a plain stair's bottom sealed with two blocks: the cell over the head and the head's side toward the step above", () => {
  const cells = sealCells(world(stair(4)), { x: 0, y: 60, z: -4 });
  assert.deepEqual(cells, [{ x: 0, y: 61, z: -3 }, { x: 0, y: 62, z: -4 }]);
  // A cave beside the bottom: more than a stair's cells open.
  const cave = stair(4);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, -1]]) for (const dy of [0, 1]) cave[`${dx},${60 + dy},${-4 + dz}`] = "air";
  assert.equal(sealCells(world(cave), { x: 0, y: 60, z: -4 }), null, `more than ${MAX_SEAL_CELLS}`);
  // Water at the bottom's side: not filled.
  const wet = stair(4);
  wet["1,60,-4"] = "water";
  assert.equal(sealCells(world(wet), { x: 0, y: 60, z: -4 }), null);
  // Sealed already: nothing to fill.
  const shut = stair(4);
  shut["0,61,-3"] = "cobblestone";
  shut["0,62,-4"] = "cobblestone";
  assert.deepEqual(sealCells(world(shut), { x: 0, y: 60, z: -4 }), []);
});

test("7q: the shaft: three down under the feet where the ground allows, one block over the head seals it", () => {
  const flat = world({});
  assert.deepEqual(shaftSpots(flat, { x: 0, y: 64, z: 0 })[0], { x: 0, y: 64, z: 0 }, "under the feet");
  // Dug: the bottom at 61, open 61 to 63; the cell over the head (63) the one to fill.
  const dug: Cells = { "0,61,0": "air", "0,62,0": "air", "0,63,0": "air" };
  assert.deepEqual(sealCells(world(dug), { x: 0, y: 61, z: 0 }), [{ x: 0, y: 63, z: 0 }]);
  assert.equal(SHAFT_DEPTH, 3);
  // A cave under the feet's column (at 60), water beside it, sand in it: the next column.
  const cave = world({ "0,60,0": "air" });
  assert.notDeepEqual(shaftSpots(cave, { x: 0, y: 64, z: 0 })[0], { x: 0, y: 64, z: 0 });
  const wet = world({ "1,62,0": "water" });
  const spots = shaftSpots(wet, { x: 0, y: 64, z: 0 });
  assert.ok(!spots.some((c) => (c.x === 0 || c.x === 2) && c.z === 0), JSON.stringify(spots.slice(0, 3)));
  const sand = world({ "0,63,0": "sand" });
  assert.notDeepEqual(shaftSpots(sand, { x: 0, y: 64, z: 0 })[0], { x: 0, y: 64, z: 0 });
  // Water all round: none.
  const sea: Cells = {};
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = 60; y <= 63; y++) sea[`${x},${y},${z}`] = "water";
  assert.deepEqual(shaftSpots(world(sea), { x: 0, y: 64, z: 0 }), []);
});

test("7q: the flights counted at night at the surface only", () => {
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0, 64, 0) },
    game: { dimension: "overworld" },
    time: { timeOfDay: 14000 },
    blockAt: () => null
  }) as unknown as Bot;
  watchNightFlights(bot);
  noteNightFlights(bot, []);
  (bot as unknown as EventEmitter).emit("reaction_start", { name: "flee", why: "health 12/20 with zombie 0.9 blocks away" });
  (bot as unknown as EventEmitter).emit("reaction_start", { name: "defend", why: "zombie 3.3 blocks away" });
  (bot as unknown as EventEmitter).emit("reaction_start", { name: "flee_group", why: "a group" });
  assert.equal(nightFlights(bot).length, 2, "flee and flee_group, not defend");
  (bot as unknown as { time: { timeOfDay: number } }).time.timeOfDay = 6000;
  (bot as unknown as EventEmitter).emit("reaction_start", { name: "flee", why: "creeper" });
  assert.equal(nightFlights(bot).length, 2, "not by day");
  assert.equal(nightFlights(bot, Date.now() + LOOP_MS + S).length, 0, "forgotten after the window");
});
