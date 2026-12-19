// Round 15b2 without a server (docs/phases/15b2.md): the owner's word of 2026-12-01 ("if he sees none right at the entry,
// strip-mine briefly (watch out for lava)"). z15f-s6 at 97.55 min: 4 of 5 ingots' worth, the 13 nether gold ores within 16 all
// in the rock, no gold worn (15b's real place). The pure half: the way into the ground (netherGold.ts stripWayOf, on z15f-s6's and
// z15c-s3's places read from their fixtures), the strip's gate (stripGate) and the gold's worth the strip counts
// (stripMine.ts netherGoldWorth).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { STRIP_BLOCKS, netherGoldKnobs, stripGate, stripWayOf, type StripGateState, type WayCell } from "./netherGold";
import { fightPlaced } from "./placed";
import { netherGoldWorth } from "./stripMine";
import { readSite, siteLookup } from "./testing/siteFixture";

/** A fixture's cells as the way's read from the feet cell `feet`. */
function siteRead(site: string, feet: { x: number; y: number; z: number }): (dx: number, dy: number, dz: number) => WayCell {
  const look = siteLookup(readSite(site));
  return (dx, dy, dz) => {
    const b = look(new Vec3(feet.x + dx, feet.y + dy, feet.z + dz));
    if (!b) return null;
    if (b.name === "lava" || b.name === "water") return "lava";
    return b.boundingBox === "block" ? "solid" : "open";
  };
}

test("15b2: the knob is on by default (netherGoldKnobs.strip; NETHER_GOLD_STRIP=off is 15b's line)", () => {
  if (process.env.NETHER_GOLD_STRIP === "off") return;
  assert.equal(netherGoldKnobs.strip, "on");
});

test("15b2: z15f-s6's place (the bot at (-2180.5, 67, 682.5), a pocket at a cavern's edge, the wall two blocks high): the way east, down into the ground's rock", () => {
  const read = siteRead("15b-z15f-s6-gold", { x: -2181, y: 67, z: 682 });
  for (const facing of ["north", "east", "south", "west"] as const) assert.equal(stripWayOf(read, facing), "east", facing);
  // At the feet's level the wall east is thin: open air over its head cell (the first drill's strip opened into it at once).
  assert.equal(read(1, 2, 0), "open");
});

test("15b2: z15c-s3's places (floors one block thick over the open Nether, the canopy): no way into the ground", () => {
  assert.equal(stripWayOf(siteRead("15b-z15c-s3-ledge", { x: 1262, y: 107, z: -1455 }), "east"), null);
  assert.equal(stripWayOf(siteRead("15b-z15c-s3-floor", { x: 1226, y: 109, z: -1499 }), "west"), null);
  assert.equal(stripWayOf(siteRead("15b-z15c-s3-canopy", { x: 1233, y: 105, z: -1601 }), "east"), null);
});

test("15b2: the way: the stair STRIP_DOWN down and the tunnel's first cells in rock, no lava; the most roof first, the facing on a tie", () => {
  // Rock everywhere: the way the bot faces.
  assert.equal(stripWayOf(() => "solid", "south"), "south");
  // Open ground over rock (a cavern's floor): into the ground, the facing.
  const ground = (_x: number, dy: number): WayCell => (dy < 0 ? "solid" : "open");
  assert.equal(stripWayOf(ground, "west"), "west");
  // Lava in the stair's second step east: east is no way; the facing passed over for the next (north).
  const lavaEast = (dx: number, dy: number, dz: number): WayCell => (dx === 2 && dy === -2 && dz === 0 ? "lava" : "solid");
  assert.equal(stripWayOf(lavaEast, "east"), "north");
  // Lava over the stair (in its roof): no way either.
  const lavaOver = (dx: number, dy: number, dz: number): WayCell => (dx === 3 && dy === -1 && dz === 0 ? "lava" : "solid");
  assert.equal(stripWayOf(lavaOver, "east"), "north");
  // An open cell under the third step north (a pocket under the stair): north is no way.
  const holeNorth = (dx: number, dy: number, dz: number): WayCell => (dz === -3 && dy === -4 ? "open" : dz > 0 || dx !== 0 ? "open" : "solid");
  assert.equal(stripWayOf(holeNorth, "north"), null);
  // A floor one block thick over a drop: none.
  assert.equal(stripWayOf((_x, dy) => (dy === -1 ? "solid" : "open"), "north"), null);
  // More roof one way: the rock over the ground only to the east.
  const roofEast = (dx: number, dy: number): WayCell => (dy < 0 || dx > 0 ? "solid" : "open");
  assert.equal(stripWayOf(roofEast, "north"), "east");
  // Unloaded: none.
  assert.equal(stripWayOf(() => null, "north"), null);
});

function gate(more: Partial<StripGateState> = {}): StripGateState {
  return { knob: "on", rule: "helmet", short: true, pickaxe: true, oreInSight: false, piglinSees: false, blocks: 93, inBastionZone: false, way: "east", now: 1_000_000, stripAgainAt: 0, ...more };
}

test("15b2: the strip's gate: short of the helmet, a pickaxe, no ore in sight, no piglin seeing, blocks to seal, no bastion, a wall, not lately", () => {
  assert.deepEqual(stripGate(gate()), { go: true, why: "" });
  assert.equal(stripGate(gate({ knob: "off" })).go, false);
  assert.equal(stripGate(gate({ rule: "pieces" })).go, false);
  assert.equal(stripGate(gate({ short: false })).go, false);
  assert.equal(stripGate(gate({ pickaxe: false })).go, false);
  assert.match(stripGate(gate({ oreInSight: true })).why, /in sight: mined as it is/);
  assert.match(stripGate(gate({ piglinSees: true })).why, /piglin/);
  assert.match(stripGate(gate({ blocks: STRIP_BLOCKS - 1 })).why, /blocks carried to seal with/);
  assert.equal(stripGate(gate({ blocks: STRIP_BLOCKS })).go, true);
  assert.match(stripGate(gate({ inBastionZone: true })).why, /bastion/);
  assert.match(stripGate(gate({ stripAgainAt: 1_000_001 })).why, /lately/);
  assert.match(stripGate(gate({ way: null })).why, /no rock under the bot/);
});

test("15b2: the strip counts the gold in nuggets' worth (9 an ingot); z15f-s6's 1 ingot and 32 nuggets are 41 of the helmet's 45", () => {
  assert.equal(netherGoldWorth({ gold_ingot: 1, gold_nugget: 32 }), 41);
  assert.equal(netherGoldWorth({ gold_ingot: 5 }), 45);
  assert.equal(netherGoldWorth({ raw_gold: 3 }), 0);
  assert.equal(netherGoldWorth({}), 0);
});

test("15b2: the gold strip's seals are its own work, not a fight's: clean_up leaves them (placed.ts fightPlaced); a flight's blocks it digs back", () => {
  assert.equal(fightPlaced({ by: "nether_gold" }), false);
  assert.equal(fightPlaced({ by: "flee_group" }), true);
  assert.equal(fightPlaced({ by: "defend" }), true);
  assert.equal(fightPlaced({ by: null }), false);
});
