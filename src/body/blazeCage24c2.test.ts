// Round 24c2 (docs/phases/24c2.md): 24c's open points 2 and 3 from z24d's death (snap-0fa94fb2, 160.0 min, "burned to a crisp
// while fighting Blaze" in mc.blazeCage, docs/phases/24c.md). The pure halves:
// - the short way up first (blazeCage.ts cageWayUpKnobs.first): within the spawner's 16, the first stand walk's way far longer
//   than the straight way (upFirst: over 3 times it and over 12 blocks) sends the bot onto the spawner's floor first (10b's
//   ontoFortress); z24d's stand walk went some 40 blocks round from 4.5 off the room's nearest stand;
// - soul sand, mud, farmland and dirt path a support and a floor in the plan's simulation (cagePlan.ts cagePlanKnobs.lowTops):
//   the emergency's walls on z24d's soul sand slope (the three cells where its rule was due on the way in) close.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { cageWayUpKnobs, upFirst, wallInStand, wayBound, wayLength, WAY_ROUND_FACTOR, WAY_ROUND_MIN } from "./blazeCage";
import { cagePlanKnobs, emergencyWalls, fillable, kindOf, planFor, type CellInfo, type CellLookup, type V3, type WorldNow } from "./cagePlan";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

test("24c2: both knobs on by default (CAGE24C2=off: the line 543992e5)", () => {
  assert.deepEqual(cageWayUpKnobs, { first: true });
  assert.deepEqual(cagePlanKnobs, { lowTops: true });
  assert.equal(WAY_ROUND_FACTOR, 3);
  assert.equal(WAY_ROUND_MIN, 12);
});

/** z24d's second call: (-630.6, 57.875, -559.9) to the room's nearest stand (-628, 56, -563) (24c: 4.05 side to side, 1.9 up). */
const Z24D_STRAIGHT = Math.hypot(-628 + 0.5 - -630.6, 56 - 57.875, -563 + 0.5 - -559.9);

test("24c2: onto the spawner's floor first only within the spawner's 16, off the fortress's floor, the knob on, with the first stand walk's way over 3 times the straight way and over 12 blocks (none within that bound, or one found that long)", () => {
  assert.ok(Z24D_STRAIGHT > 4.4 && Z24D_STRAIGHT < 4.6, String(Z24D_STRAIGHT));
  // The bound the search is held to: 3 times the straight way, at least 12.
  assert.ok(Math.abs(wayBound(Z24D_STRAIGHT) - 3 * Z24D_STRAIGHT) < 1e-9);
  assert.equal(wayBound(2), 12);
  // z24d's way round (the stair room, the corridor, the platform's steps): none within the bound (the bounded search), or the
  // whole way found: some 40 blocks.
  assert.equal(upFirst({ knob: true, near: true, onFortress: false, way: "none", straight: Z24D_STRAIGHT }), true);
  assert.equal(upFirst({ knob: true, near: true, onFortress: false, way: 40, straight: Z24D_STRAIGHT }), true);
  assert.equal(upFirst({ knob: false, near: true, onFortress: false, way: "none", straight: Z24D_STRAIGHT }), false);
  assert.equal(upFirst({ knob: true, near: false, onFortress: false, way: "none", straight: Z24D_STRAIGHT }), false);
  // On a fortress floor already (10b's ontoFortress walks nowhere from there): the line's stand walks.
  assert.equal(upFirst({ knob: true, near: true, onFortress: true, way: "none", straight: Z24D_STRAIGHT }), false);
  // The search out of its time: nothing known, the line's stand walks (and 10b's way up after them).
  assert.equal(upFirst({ knob: true, near: true, onFortress: false, way: null, straight: Z24D_STRAIGHT }), false);
  // Not three times the straight way.
  assert.equal(upFirst({ knob: true, near: true, onFortress: false, way: 13, straight: Z24D_STRAIGHT }), false);
  assert.equal(upFirst({ knob: true, near: true, onFortress: false, way: 14, straight: Z24D_STRAIGHT }), true);
  // Three times a short way, but not over 12 blocks: a step's or a fence end's way round.
  assert.equal(upFirst({ knob: true, near: true, onFortress: false, way: 12, straight: 2 }), false);
  assert.equal(upFirst({ knob: true, near: true, onFortress: false, way: 12.5, straight: 2 }), true);
  // A way straight in.
  assert.equal(upFirst({ knob: true, near: true, onFortress: false, way: 5, straight: Z24D_STRAIGHT }), false);
});

test("24c2: a planned way's length runs from the start through each node", () => {
  assert.equal(wayLength({ x: 0, y: 0, z: 0 }, []), 0);
  assert.equal(wayLength({ x: 0.5, y: 64, z: 0.5 }, [{ x: 3.5, y: 64, z: 0.5 }, { x: 3.5, y: 64, z: 4.5 }]), 7);
  assert.ok(Math.abs(wayLength({ x: 0, y: 0, z: 0 }, [{ x: 1, y: 1, z: 1 }]) - Math.sqrt(3)) < 1e-9);
});

test("24c2: soul sand, mud, farmland and dirt path are full to the plan with the knob on, partial with it off; a slab and stairs stay partial", () => {
  const was = cagePlanKnobs.lowTops;
  try {
    for (const name of ["soul_sand", "mud", "farmland", "dirt_path", "minecraft:soul_sand"]) {
      cagePlanKnobs.lowTops = true;
      assert.equal(kindOf({ name, full: false }), "full", name);
      cagePlanKnobs.lowTops = false;
      assert.equal(kindOf({ name, full: false }), "partial", name);
    }
    cagePlanKnobs.lowTops = true;
    for (const name of ["nether_brick_slab", "nether_brick_stairs", "chest", "soul_campfire"]) assert.equal(kindOf({ name, full: false }), "partial", name);
    assert.equal(kindOf({ name: "soul_soil", full: true }), "full");
    assert.equal(kindOf({ name: "soul_fire", full: false }), "open");
  } finally {
    cagePlanKnobs.lowTops = was;
  }
});

/** The place as the call began (the fixture 24c-z24d-cage, read from the run's world; its fires out), as the cage reads it (24c's test). */
function placeOf(): { lookup: CellLookup; world: WorldNow } {
  const site = readSite("24c-z24d-cage");
  const w = siteWorld(site, () => "minecraft:netherrack");
  const K = site.kept;
  for (let x = K.x0; x <= K.x1; x++) for (let y = K.y0; y <= K.y1; y++) for (let z = K.z0; z <= K.z1; z++) {
    if (/fire$/.test(w.getBlock(new Vec3(x, y, z))?.name ?? "")) w.setBlockStateId(new Vec3(x, y, z), 0);
  }
  const full = (p: V3): boolean => {
    const b = w.getBlock(new Vec3(p.x, p.y, p.z)) as unknown as { boundingBox?: string; shapes?: number[][] } | null;
    return !!b && b.boundingBox === "block" && Array.isArray(b.shapes) && b.shapes.length === 1 && b.shapes[0].join() === "0,0,0,1,1,1";
  };
  const lookup: CellLookup = (x, y, z): CellInfo | null => {
    const b = w.getBlock(new Vec3(x, y, z));
    return b ? { name: b.name, full: full({ x, y, z }) } : null;
  };
  const world: WorldNow = { full, open: (p) => fillable(kindOf(lookup(p.x, p.y, p.z))), post: (p) => /fence/.test(lookup(p.x, p.y, p.z)?.name ?? "") };
  return { lookup, world };
}

test("24c2: on z24d's soul sand slope the emergency's walls close with the knob (wallInStand, 21a's `fewer`): a step west at the call's cell, a step south at the second (6 walls against 8), its own cell at the third; with it off none closes (24c's open point 3)", () => {
  const { lookup, world } = placeOf();
  const plan = planFor(lookup, { x: -627, y: 56, z: -565 }, 3);
  const sides = (s: V3): V3[] | null => emergencyWalls(plan, world, s)?.cells.filter((c) => c.y !== s.y + 2) ?? null;
  const cells: Array<[V3, V3]> = [
    // Where the call began (its first due 3 s in): its own cell's east and north walls stand over the pit's air, nothing to
    // click under them (the slope 1 lower east, the dip north); the cell west of it on the soul sand closes.
    [{ x: -631, y: 58, z: -560 }, { x: -632, y: 58, z: -560 }],
    // Where the walk was at the second due: its own cell closes with 8, the cell south with 6 (21a's `fewer`: 2 fewer, over 5).
    [{ x: -634, y: 58, z: -556 }, { x: -634, y: 58, z: -555 }],
    // At the third, on the slope's top by the stair room: its own cell.
    [{ x: -641, y: 60, z: -556 }, { x: -641, y: 60, z: -556 }]
  ];
  const was = cagePlanKnobs.lowTops;
  try {
    cagePlanKnobs.lowTops = true;
    for (const [at, stand] of cells) assert.deepEqual(wallInStand(plan, lookup, at, sides, () => false, true), { stand, closable: true }, `${at.x},${at.y},${at.z}`);
    // A mob in the stand a step aside: not that one (the owner's "not inside a blaze"); the call's cell then has none that closes.
    assert.deepEqual(wallInStand(plan, lookup, cells[0][0], sides, (s) => s.x === -632 && s.z === -560, true), { stand: cells[0][0], closable: false });
    cagePlanKnobs.lowTops = false;
    for (const [at] of cells) assert.deepEqual(wallInStand(plan, lookup, at, sides, () => false, true), { stand: at, closable: false }, `${at.x},${at.y},${at.z}`);
  } finally {
    cagePlanKnobs.lowTops = was;
  }
});
