// Round 16j without a server (docs/phases/16j.md), the owner's word of 2026-12-01 to "should 'walk on and look for netherrack'
// cover a floor too thin for the strip too?": "Yes, walk on then too". The pure half: when the watch walks on
// (netherGold.ts rackWanted with thin), its words (walkWhyOf), and the stand on z15c-s3's run's tunnels on a netherrack floor one
// block thick over the open Nether, read from the fixture 16j-z15c-s3-thin (world.z15c-s3-death).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { netherGoldKnobs, rackWanted, stripStandOf, stripWayOf, walkWhyOf, type WayCell } from "./netherGold";
import { NETHERRACK_ROCK } from "./stripPlan";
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

/** The fixture's stands within 32 of `from` (a netherrack top with air in the two cells over it), nearest first (no sight here). */
function standsOf(site: string, from: P): P[] {
  const look = siteLookup(readSite(site));
  const name = (x: number, y: number, z: number): string | undefined => look(new Vec3(x, y, z))?.name;
  const airy = (n: string | undefined): boolean => n === "air" || n === "cave_air";
  const out: Array<P & { d: number }> = [];
  for (let dx = -32; dx <= 32; dx++) for (let dy = -32; dy <= 32; dy++) for (let dz = -32; dz <= 32; dz++) {
    const x = from.x + dx;
    const y = from.y + dy;
    const z = from.z + dz;
    if (!["netherrack", "crimson_nylium", "warped_nylium"].includes(name(x, y, z) ?? "") || !airy(name(x, y + 1, z)) || !airy(name(x, y + 2, z))) continue;
    const d = Math.hypot(dx, dy + 1, dz);
    if (d <= 32 && !(dx === 0 && dz === 0)) out.push({ x, y: y + 1, z, d });
  }
  return out.sort((a, b) => a.d - b.d).map(({ x, y, z }) => ({ x, y, z }));
}

const SITE = "16j-z15c-s3-thin";

test("16j: the knob is on by default (netherGoldKnobs.thin; NETHER_GOLD_THIN=off is 16a's line)", () => {
  if (process.env.NETHER_GOLD_THIN === "off") return;
  assert.equal(netherGoldKnobs.thin, "on");
});

test("16j: with thin, any place with no way into netherrack sends the watch on; where a way is, nothing changes", () => {
  // A netherrack floor one block thick over a drop (z15c-s3's ledge): 16a's line no walk, the fix on.
  const thinFloor = (_x: number, dy: number): WayCell => (dy === -1 ? "solid" : "open");
  assert.equal(rackWanted(thinFloor, "north"), false);
  assert.equal(rackWanted(thinFloor, "north", true), true);
  // Lava under the netherrack floor: the same.
  const overLava = (_x: number, dy: number): WayCell => (dy === -1 ? "solid" : dy < -1 ? "lava" : "open");
  assert.equal(rackWanted(overLava, "north"), false);
  assert.equal(rackWanted(overLava, "north", true), true);
  // A pocket under every stair (netherrack two thick, then open): the stair would break into it.
  const pocket = (_x: number, dy: number): WayCell => (dy >= 0 ? "open" : dy >= -2 ? "solid" : "open");
  assert.equal(stripWayOf(pocket, "north", true), null);
  assert.equal(rackWanted(pocket, "north", true), true);
  // Netherrack ground: a way here, the strip as before, no walk either way.
  const ground = (_x: number, dy: number): WayCell => (dy < 0 ? "solid" : "open");
  assert.equal(rackWanted(ground, "north"), false);
  assert.equal(rackWanted(ground, "north", true), false);
  // Basalt over a cave, netherrack over basalt: 16a's walk, unchanged.
  const basaltOverCave = (_x: number, dy: number): WayCell => (dy === -1 || dy === -2 ? "rock" : "open");
  assert.equal(rackWanted(basaltOverCave, "north"), true);
  assert.equal(rackWanted(basaltOverCave, "north", true), true);
  const skin = (_x: number, dy: number): WayCell => (dy >= 0 ? "open" : dy >= -2 ? "solid" : "rock");
  assert.equal(rackWanted(skin, "north", true), true);
});

test("16j: the walk's words: other rock under the feet, other rock under the netherrack (16a's), or the netherrack too thin", () => {
  assert.equal(walkWhyOf((_x, dy) => (dy === -1 || dy === -2 ? "rock" : "open"), "basalt"), "basalt under the bot, not netherrack");
  assert.equal(walkWhyOf((_x, dy) => (dy >= 0 ? "open" : dy >= -2 ? "solid" : "rock"), "netherrack"), "other rock under the netherrack here");
  assert.equal(walkWhyOf((_x, dy) => (dy === -1 ? "solid" : "open"), "netherrack"), "the netherrack here too thin for a strip (open space or lava under it)");
});

test("16j: z15c-s3's ledge (1262.5, 107, -1454.5, on the ore its watch left): no way, 16a's line no walk, the fix walks; stands on its tunnel", () => {
  const cells = siteCells(SITE);
  const feet = { x: 1262, y: 107, z: -1455 };
  const read = around(cells, feet);
  // The floor one block thick: the ore under the feet, the cavern under it (wart blocks at y 79).
  assert.equal(cells({ x: 1262, y: 106, z: -1455 }), "solid");
  assert.equal(cells({ x: 1262, y: 105, z: -1455 }), "open");
  for (const facing of ["north", "east", "south", "west"] as const) {
    assert.equal(stripWayOf(read, facing, true), null, facing);
    assert.equal(stripWayOf(read, facing, false), null, facing);
    assert.equal(rackWanted(read, facing), false, facing);
    assert.equal(rackWanted(read, facing, true), true, facing);
  }
  assert.match(walkWhyOf(read, "nether_gold_ore"), /too thin/);
  // Without the sight (the server's look has it): the run's tunnel's deeper end, 17 north.
  assert.deepEqual(stripStandOf(standsOf(SITE, feet), cells, feet), { stand: { x: 1262, y: 106, z: -1472 }, way: "north" });
  // 6 north in the same tunnel, the same stand.
  const n6 = { x: 1262, y: 107, z: -1461 };
  assert.equal(rackWanted(around(cells, n6), "north"), false);
  assert.equal(rackWanted(around(cells, n6), "north", true), true);
  assert.deepEqual(stripStandOf(standsOf(SITE, n6), cells, n6), { stand: { x: 1262, y: 106, z: -1472 }, way: "north" });
});

test("16j: z15c-s3's floor (the tunnel's end at (1226.5, 109, -1498.5) over the cavern to the lava sea): no way, the fix walks on", () => {
  const cells = siteCells(SITE);
  const feet = { x: 1226, y: 109, z: -1499 };
  const read = around(cells, feet);
  assert.equal(cells({ x: 1226, y: 108, z: -1499 }), "solid");
  assert.equal(cells({ x: 1226, y: 107, z: -1499 }), "open");
  for (const facing of ["north", "east", "south", "west"] as const) {
    assert.equal(stripWayOf(read, facing, true), null, facing);
    assert.equal(rackWanted(read, facing), false, facing);
    assert.equal(rackWanted(read, facing, true), true, facing);
  }
  const found = stripStandOf(standsOf(SITE, feet), cells, feet);
  assert.ok(found, "a stand on netherrack within 32");
  assert.equal(cells({ ...found.stand, y: found.stand.y - 1 }), "solid");
  // 4 east in the same tunnel.
  const e4 = { x: 1230, y: 109, z: -1500 };
  assert.equal(rackWanted(around(cells, e4), "east"), false);
  assert.equal(rackWanted(around(cells, e4), "east", true), true);
});

test("16j: z15f-s6's place (a way east): the knob changes nothing where a way is", () => {
  const read = around(siteCells("16a-z15f-s6-wide"), { x: -2181, y: 67, z: 682 });
  for (const facing of ["north", "east", "south", "west"] as const) {
    assert.equal(stripWayOf(read, facing, true), "east", facing);
    assert.equal(rackWanted(read, facing, true), false, facing);
  }
});
