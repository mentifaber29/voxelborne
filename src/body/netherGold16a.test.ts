// Round 16a without a server (docs/phases/16a.md), the owner's word of 2026-12-01 (netherGold.ts has it whole): "dig through
// netherrack ... with small tunnels left and right as in the overworld's strip mining ... not in other rock such as basalt, in
// that case walk on and look for netherrack". The pure half: the way into the ground only through netherrack (netherGold.ts
// stripWayOf with rackOnly), when other rock sends the watch on (rackWanted), the stand it walks to (stripStandOf), the cells the
// strip leaves (stripPlan.ts otherRock); on z15f-s6's place and z15g-s9's arrival in a basalt delta, read from their fixtures.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { netherGoldKnobs, rackWanted, stripStandOf, stripWayOf, type WayCell } from "./netherGold";
import { NETHERRACK_ROCK, otherRock, patternYield } from "./stripPlan";
import { readSite, siteLookup } from "./testing/siteFixture";

type P = { x: number; y: number; z: number };

/** A fixture's cells as the way reads them (netherGold.ts wayCellOf): netherrack "solid", other full blocks "rock". */
function siteCells(site: string): (p: P) => WayCell {
  const look = siteLookup(readSite(site));
  return (p) => {
    const b = look(new Vec3(p.x, p.y, p.z));
    if (!b) return null;
    if (b.name === "lava" || b.name === "water") return "lava";
    if (b.boundingBox === "block" && b.name !== "bedrock") return NETHERRACK_ROCK.has(b.name) ? "solid" : "rock";
    return "open";
  };
}
const around = (cells: (p: P) => WayCell, feet: P) => (dx: number, dy: number, dz: number): WayCell => cells({ x: feet.x + dx, y: feet.y + dy, z: feet.z + dz });

/** The fixture's stands within `r` of `from` (a netherrack top with air in the two cells over it), nearest first (no sight here). */
function standsOf(site: string, from: P, r: number): P[] {
  const look = siteLookup(readSite(site));
  const name = (x: number, y: number, z: number): string | undefined => look(new Vec3(x, y, z))?.name;
  const airy = (n: string | undefined): boolean => n === "air" || n === "cave_air";
  const out: Array<P & { d: number }> = [];
  for (let dx = -r; dx <= r; dx++) for (let dy = -12; dy <= 12; dy++) for (let dz = -r; dz <= r; dz++) {
    const x = from.x + dx;
    const y = from.y + dy;
    const z = from.z + dz;
    if (!["netherrack", "crimson_nylium", "warped_nylium"].includes(name(x, y, z) ?? "") || !airy(name(x, y + 1, z)) || !airy(name(x, y + 2, z))) continue;
    const d = Math.hypot(dx, dy + 1, dz);
    if (d <= r && !(dx === 0 && dz === 0)) out.push({ x, y: y + 1, z, d });
  }
  return out.sort((a, b) => a.d - b.d).map(({ x, y, z }) => ({ x, y, z }));
}

test("16a: the knob is on by default (netherGoldKnobs.netherrack; NETHER_GOLD_NETHERRACK=off is 15b2's line)", () => {
  if (process.env.NETHER_GOLD_NETHERRACK === "off") return;
  assert.equal(netherGoldKnobs.netherrack, "on");
});

test("16a: the strip leaves other rock: netherrack, its nylium and its ores are dug; basalt, blackstone, magma, soul sand and the rest not", () => {
  for (const n of ["netherrack", "crimson_nylium", "warped_nylium", "nether_gold_ore", "nether_quartz_ore"]) assert.equal(otherRock(n, true), false, n);
  for (const n of ["basalt", "polished_basalt", "smooth_basalt", "blackstone", "gilded_blackstone", "magma_block", "soul_sand", "soul_soil", "gravel", "glowstone", "ancient_debris", "obsidian", "nether_bricks"]) assert.equal(otherRock(n, true), true, n);
  // Not full blocks (plants, fire, air): no rock, dug or walked through as before.
  assert.equal(otherRock("crimson_roots", false), false);
  assert.equal(otherRock("air", false), false);
});

test("16a: the pattern stays 9k's: shafts every 3 show the most blocks a dig of every 2 to 5 (patternYield)", () => {
  const every3 = patternYield(3, 4).perDug;
  for (const every of [2, 4, 5]) assert.ok(every3 > patternYield(every, 4).perDug, `every ${every}`);
});

test("16a: the way only through netherrack: other rock anywhere in the stair or the tunnel's first cells and the way is none (rackOnly)", () => {
  // Netherrack everywhere: the facing, as before.
  assert.equal(stripWayOf(() => "solid", "south", true), "south");
  // Basalt everywhere: 15b2's line digs into it, the rule finds none.
  assert.equal(stripWayOf(() => "rock", "south", false), "south");
  assert.equal(stripWayOf(() => "rock", "south", true), null);
  // A basalt cell in the stair's third step east (a cell it digs): east is no way, the next (north) is.
  const basaltEast = (dx: number, dy: number, dz: number): WayCell => (dx === 3 && dy === -3 && dz === 0 ? "rock" : "solid");
  assert.equal(stripWayOf(basaltEast, "east", true), "north");
  assert.equal(stripWayOf(basaltEast, "east", false), "east");
  // Basalt over a step's head (dug for the step) or as the tunnel's floor (not dug): no way either.
  const overHead = (dx: number, dy: number, dz: number): WayCell => (dx === 2 && dy === 0 && dz === 0 ? "rock" : "solid");
  assert.equal(stripWayOf(overHead, "east", true), "north");
  const floorEast = (dx: number, dy: number, dz: number): WayCell => (dx === 6 && dy === -5 && dz === 0 ? "rock" : "solid");
  assert.equal(stripWayOf(floorEast, "east", true), "north");
});

test("16a: other rock sends the watch on: basalt under the feet, or netherrack over basalt; a thin floor, open ground, lava or netherrack do not", () => {
  // Standing on basalt over a cave (z15g-s9's portal): no way for the line either, the floor is other rock.
  const basaltOverCave = (_x: number, dy: number): WayCell => (dy === -1 || dy === -2 ? "rock" : dy < -2 ? "open" : "open");
  assert.equal(rackWanted(basaltOverCave, "north"), true);
  // Netherrack two thick over basalt: the line's way goes into the basalt.
  const skin = (_x: number, dy: number): WayCell => (dy >= 0 ? "open" : dy >= -2 ? "solid" : "rock");
  assert.equal(stripWayOf(skin, "north", false), "north");
  assert.equal(rackWanted(skin, "north"), true);
  // A netherrack floor one block thick over a drop (z15c-s3's ledge): no way for 15b2 either, no walk.
  assert.equal(rackWanted((_x, dy) => (dy === -1 ? "solid" : "open"), "north"), false);
  // Netherrack ground: a way here, no walk.
  assert.equal(rackWanted((_x, dy) => (dy < 0 ? "solid" : "open"), "north"), false);
  // Lava under the netherrack floor: no walk (not other rock).
  assert.equal(rackWanted((_x, dy) => (dy === -1 ? "solid" : dy < -1 ? "lava" : "open"), "north"), false);
});

test("16a: the stand walked to: the nearest whose floor is netherrack, its feet and head open, its way through netherrack", () => {
  // A world: basalt for x < 5, netherrack for x >= 5, open above y 0 (the ground's top at y -1).
  const world = (p: P): WayCell => (p.y >= 0 ? "open" : p.x < 5 ? "rock" : "solid");
  const from = { x: 0, y: 0, z: 0 };
  const stands = [{ x: 3, y: 0, z: 0 }, { x: 5, y: 0, z: 1 }, { x: 9, y: 0, z: 0 }];
  // (3, 0, 0) stands on basalt; (5, 0, 1) on netherrack, but its way west runs into the basalt: its way east (toward it from the bot).
  assert.deepEqual(stripStandOf(stands, world, from), { stand: { x: 5, y: 0, z: 1 }, way: "east" });
  // A stand whose head cell is rock: passed over.
  const roofed = (p: P): WayCell => (p.x === 5 && p.z === 1 && p.y === 1 ? "solid" : world(p));
  assert.deepEqual(stripStandOf(stands, roofed, from), { stand: { x: 9, y: 0, z: 0 }, way: "east" });
  // None on netherrack: none.
  assert.equal(stripStandOf([{ x: 3, y: 0, z: 0 }], world, from), null);
});

test("16a: z15f-s6's place (the bot at (-2180.5, 67, 682.5) on netherrack): the way east as in 15b2, no walk", () => {
  const cells = siteCells("16a-z15f-s6-wide");
  const read = around(cells, { x: -2181, y: 67, z: 682 });
  for (const facing of ["north", "east", "south", "west"] as const) {
    assert.equal(stripWayOf(read, facing, true), "east", facing);
    assert.equal(rackWanted(read, facing), false, facing);
  }
  // The basalt delta's edge south of the place (15b2's second strip, south from it, ran into it): at the tunnel's level (y 63)
  // and the shafts' (y 64) netherrack to z 700, basalt from z 701 to 703 on.
  assert.equal(cells({ x: -2181, y: 63, z: 700 }), "solid");
  assert.equal(cells({ x: -2181, y: 63, z: 701 }), "rock");
  assert.equal(cells({ x: -2181, y: 64, z: 702 }), "rock");
});

test("16a: z15g-s9's arrival on basalt (the portal's east side): no way for either, other rock; the walk on to the netherrack east", () => {
  const cells = siteCells("16a-z15g-s9-basalt");
  const feet = { x: -1211, y: 58, z: -260 };
  const read = around(cells, feet);
  for (const facing of ["north", "east", "south", "west"] as const) {
    assert.equal(stripWayOf(read, facing, false), null, facing);
    assert.equal(stripWayOf(read, facing, true), null, facing);
    assert.equal(rackWanted(read, facing), true, facing);
  }
  const found = stripStandOf(standsOf("16a-z15g-s9-basalt", feet, 32), cells, feet);
  assert.ok(found, "a stand on netherrack within 32");
  assert.equal(cells({ ...found.stand, y: found.stand.y - 1 }), "solid");
  assert.ok(Math.hypot(found.stand.x - feet.x, found.stand.z - feet.z) <= 32);
  assert.deepEqual(found, { stand: { x: -1200, y: 58, z: -268 }, way: "east" });
});

test("16a: z15g-s9's basalt mound by the portal (-1207, 63, -261): 15b2's way goes north into basalt, the rule walks on", () => {
  const cells = siteCells("16a-z15g-s9-basalt");
  const feet = { x: -1207, y: 63, z: -261 };
  const read = around(cells, feet);
  assert.equal(cells({ ...feet, y: feet.y - 1 }), "rock");
  assert.equal(stripWayOf(read, "north", false), "north");
  assert.equal(stripWayOf(read, "north", true), null);
  assert.equal(rackWanted(read, "north"), true);
  const found = stripStandOf(standsOf("16a-z15g-s9-basalt", feet, 32), cells, feet);
  assert.ok(found);
  assert.equal(cells({ ...found.stand, y: found.stand.y - 1 }), "solid");
});
