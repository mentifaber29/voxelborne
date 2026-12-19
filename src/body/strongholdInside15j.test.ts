// 15j: the owner's test of being in the stronghold (strongholdInside.ts), on made-up pieces and on z15i-s11's real
// stronghold and cave (the fixture 15j-z15i-s11-stronghold, read from the run's world at its death).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { FLOOR_DOWN, ROOF_UP, STRONGHOLD_FLOORS, STRONGHOLD_SHELL, botInside, insideFrontier, insideStand, ownCell, standKind, type InsideCell } from "./strongholdInside";
import { readSite, siteLookup } from "./testing/siteFixture";

/** A made-up world: blocks by "x,y,z", air elsewhere within the box, stone outside it, unknown where `unknown` says. */
function world(blocks: Record<string, string>, unknown: (x: number, y: number, z: number) => boolean = () => false): InsideCell {
  return (x, y, z) => {
    if (unknown(x, y, z)) return null;
    const name = blocks[`${x},${y},${z}`] ?? (Math.abs(x) <= 12 && Math.abs(z) <= 12 && y >= -20 && y <= 30 ? "air" : "stone");
    return { name, open: /^(air|cave_air|water|torch|cobweb)$/.test(name) };
  };
}

/** A corridor along x (x -5..5): its floor at y 0, walls at z -2 and 2, its roof at y `roof`, every block `brick`. */
function corridor(roof = 4, brick = "stone_bricks", fill?: string): Record<string, string> {
  const b: Record<string, string> = {};
  for (let x = -5; x <= 5; x++) {
    for (let z = -2; z <= 2; z++) {
      b[`${x},0,${z}`] = brick;
      b[`${x},${roof},${z}`] = brick;
    }
    for (let y = 1; y < roof; y++) {
      b[`${x},${y},-2`] = brick;
      b[`${x},${y},2`] = brick;
      if (fill) for (let z = -1; z <= 1; z++) b[`${x},${y},${z}`] = fill;
    }
  }
  return b;
}

test("in a corridor: its floor under the feet and its ceiling over the head", () => {
  const w = world(corridor());
  assert.equal(insideStand(w, 0, 1, 0), true);
  assert.equal(standKind(w, 0, 1, 0), "inside");
  // Mossy, cracked, infested: all its floors.
  for (const brick of ["mossy_stone_bricks", "cracked_stone_bricks", "infested_stone_bricks", "smooth_stone_slab"]) assert.equal(insideStand(world(corridor(4, brick)), 0, 1, 0), true, brick);
});

test("on its roof (z15i-s11's cave over the start): bricks under the feet, the cave over the head: not in it", () => {
  const b = corridor();
  // The cave over the roof: open up to its rock 6 over the roof, and wide open.
  const w = world(b);
  assert.equal(standKind(w, 0, 5, 0), "roof");
  assert.equal(insideStand(w, 0, 5, 0), false);
  assert.equal(botInside(w, { x: 0, y: 5, z: 0 }), false);
  // Its rock low over the roof (a crawl over it): still the cave's rock, not its ceiling.
  const low: Record<string, string> = { ...b };
  for (let x = -5; x <= 5; x++) for (let z = -2; z <= 2; z++) low[`${x},7,${z}`] = "stone";
  assert.equal(standKind(world(low), 0, 5, 0), "roof");
  // Building along its roof: a cobblestone the bot put there is no ceiling of it.
  const built: Record<string, string> = { ...b, "0,7,0": "cobblestone" };
  assert.equal(insideStand(world(built), 0, 5, 0), false);
});

test("the cave's own floor, beside its wall: not in it", () => {
  const w = world({ ...corridor(), "0,0,-4": "stone", "0,1,-3": "air" });
  assert.equal(standKind(w, 0, 1, -4), "off");
  assert.equal(standKind(w, 0, 1, -3), "off");
});

test("its ceiling up to ROOF_UP over the feet (a tall library's 9), not further", () => {
  assert.equal(insideStand(world(corridor(1 + ROOF_UP)), 0, 1, 0), true);
  assert.equal(insideStand(world(corridor(2 + ROOF_UP)), 0, 1, 0), false);
  // The library's balcony (oak_planks) over its floor counts as its ceiling, its chandelier's fence too.
  const lib = corridor(10);
  lib["0,6,0"] = "oak_planks";
  assert.equal(insideStand(world(lib), 0, 1, 0), true);
  assert.equal(insideStand(world(lib), 0, 7, 0), true);
  // A mineshaft's planks under the feet and over the head: not its.
  const shaft: Record<string, string> = { "0,0,0": "oak_planks", "0,3,0": "oak_planks" };
  assert.equal(insideStand(world(shaft), 0, 1, 0), false);
  // The bot's own scaffold (cobblestone) under the feet in its corridor: not its floor; beside a cell of its floor, the bot is in it.
  const scaffold = { ...corridor(), "0,0,0": "cobblestone" };
  assert.equal(insideStand(world(scaffold), 0, 1, 0), false);
  assert.equal(botInside(world(scaffold), { x: 0, y: 1, z: 0 }), true);
});

test("a flooded corridor: the floor through the water, up to FLOOR_DOWN", () => {
  const w = world(corridor(4, "stone_bricks", "water"));
  assert.equal(insideStand(w, 0, 1, 0), true);
  assert.equal(insideStand(w, 0, FLOOR_DOWN, 0), true);
});

test("the map's ceiling unseen over a cell: a cell beside it under its ceiling seen stands for it; nothing seen, no", () => {
  const b = corridor();
  // The far end of a corridor: its ceiling over x 5 not seen.
  const w = world(b, (x, y) => x === 5 && y >= 2);
  assert.equal(insideStand(w, 5, 1, 0), true);
  const none = world(b, (x, y) => y >= 2);
  assert.equal(insideStand(none, 0, 1, 0), false);
});

test("the bot beside a cell in it (a hole's edge, a doorway) is in it; on the roof beside its hole, not", () => {
  const b = corridor();
  // A hole dug in its roof over (0, 1, 0): right under it the cave over the head, beside it the ceiling.
  delete b["0,4,0"];
  const w = world(b);
  assert.equal(insideStand(w, 0, 1, 0), false);
  assert.equal(botInside(w, { x: 0, y: 1, z: 0 }), true);
  assert.equal(botInside(w, { x: 1, y: 5, z: 0 }), false);
});

test("its frontier inside: beside a cell in it; a cave's frontier on its roof is not its own", () => {
  const w = world(corridor());
  const cells = new Map<number, { x: number; y: number; z: number }>([
    [1, { x: 6, y: 1, z: 0 }],
    [2, { x: 0, y: 6, z: 3 }]
  ]);
  const open = (x: number, y: number, z: number): boolean => w(x, y, z)?.open === true;
  const inside = (x: number, y: number, z: number): boolean => insideStand(w, x, y, z);
  assert.deepEqual(insideFrontier([1, 2], (k) => cells.get(k)!, open, inside), [1]);
});

test("the map's reading (ownCell): its own unless what was seen says otherwise, one side seen to be its", () => {
  // A flooded corridor 6 deep: the floor under the water out of reach (unseen), its ceiling seen: its own.
  const b = corridor(8, "stone_bricks", "water");
  const deep = world(b, (x, y) => y === 0);
  assert.equal(ownCell(deep, 0, 5, 0), true);
  assert.equal(insideStand(deep, 0, 5, 0), false);
  // Its floor seen, its ceiling not yet: its own.
  assert.equal(ownCell(world(corridor(), (x, y) => y >= 3), 0, 1, 0), true);
  // On its roof, the cave's rock seen over the head: not; nothing seen over it, its floor's bricks under: its own (the
  // walk's look there sees the rock, and the bot's own test decides).
  const roof: Record<string, string> = { ...corridor() };
  for (let x = -5; x <= 5; x++) for (let z = -2; z <= 2; z++) roof[`${x},8,${z}`] = "stone";
  assert.equal(ownCell(world(roof), 0, 5, 0), false);
  assert.equal(ownCell(world(roof, (x, y) => y >= 6), 0, 5, 0), true);
  // A cave beside it: its stone floor seen: not, whatever is over it; nothing seen of floor and ceiling: not.
  const cave = world({ ...corridor(), "0,0,-4": "stone" });
  assert.equal(ownCell(cave, 0, 1, -4), false);
  assert.equal(ownCell(world({}, (x, y) => y <= 0 || y >= 2), 0, 1, 0), false);
  // Open 3 down under it (a cell in the air of a cave over its roof's hole): not.
  assert.equal(ownCell(world(corridor(), (x, y) => y >= 9), 0, 8, 0), false);
});

test("its floors and its shell: its palette, no doors or bars underfoot, no cobblestone over the head", () => {
  for (const n of ["stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "infested_stone_bricks", "smooth_stone_slab", "stone_brick_stairs", "cobblestone_stairs", "oak_planks", "end_portal_frame"]) assert.ok(STRONGHOLD_FLOORS.has(n), n);
  for (const n of ["iron_bars", "iron_door", "oak_door", "stone", "deepslate", "cobblestone"]) assert.ok(!STRONGHOLD_FLOORS.has(n), n);
  assert.ok(!STRONGHOLD_SHELL.has("cobblestone"));
  assert.ok(STRONGHOLD_SHELL.has("iron_bars") && STRONGHOLD_SHELL.has("oak_fence"));
});

// z15i-s11's world at its death: where its explorer took the cave for the stronghold, by the owner's test.
const site = siteLookup(readSite("15j-z15i-s11-stronghold"));
const real: InsideCell = (x, y, z) => {
  const b = site(new Vec3(x, y, z));
  return b ? { name: b.name, open: b.boundingBox === "empty" } : null;
};

test("z15i-s11's cave walk (248.9 to 257.8 min): never in its stronghold", () => {
  // The steps' places and the bot's (the trace's state positions), the death's place last.
  for (const [x, y, z] of [[-13979, -6, -2509], [-13990, -6, -2499], [-13974, -9, -2511], [-14020, -26, -2550], [-14025, -49, -2564], [-14042, -54, -2579], [-13988, -13, -2542], [-13933, -41, -2540], [-13944, -41, -2541]]) {
    assert.notEqual(standKind(real, x, y, z), "inside", `(${x}, ${y}, ${z})`);
  }
  // In its hole over the start (-13979, -7, -2510): the start's roof under the feet, the cave over the head.
  assert.equal(standKind(real, -13979, -7, -2510), "roof");
});

test("z15i-s11's stronghold: in its portal room, by its frames, it is in it", () => {
  assert.equal(standKind(real, -13938, -15, -2500), "inside");
  assert.equal(real(-13931, -15, -2499)?.name, "end_portal_frame");
});
