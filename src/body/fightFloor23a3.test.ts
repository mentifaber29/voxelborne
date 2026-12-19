// Round 23a3 (docs/phases/23a3.md; the coordinator's review of 23a2): in a fight no step onto a floating floor over lava or a
// drop the health does not outlive (fightEdge.ts floatingFallUnder, fightFloorBarred: nav.ts's step rule), and no chase at a mob
// that stands on or beside one (fightFloorNear, fightWaitFor: combat.ts attack's wait). On synthetic floors and on z23c's place
// (the fixture 23a-z23c-band with its band put back, enderGravel23a.itest.ts's BAND).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { fallingFloorUnder } from "./endermanFight";
import { DROP_LOOK, FALL_ONTO_LAVA, fightFloorBarred, fightFloorNear, fightWaitFor, floatingFallUnder, unsafeDrop } from "./fightEdge";
import { readSite, siteLookup } from "./testing/siteFixture";

type Info = { name: string; boundingBox: string };
const EMPTY = /air|lava|water|fire|grass|fern|vine|snow$/;
const block = (name: string): Info => ({ name, boundingBox: EMPTY.test(name) ? "empty" : "block" });

/** 23a's band drill over plain air: gravel x -2..2, z -6..6 at y 65 over `under` (air) down to stone at y 59, stone plateaus beside. */
function airBand(under = "air"): (p: Vec3) => Info {
  return (p) => {
    if (p.y <= 59) return block("stone");
    if (p.y > 65 || Math.abs(p.z) > 6) return block("air");
    if (Math.abs(p.x) >= 3 && Math.abs(p.x) <= 9) return block("stone");
    if (Math.abs(p.x) <= 2) return block(p.y === 65 ? "gravel" : under);
    return block("air");
  };
}

/** The same band with lava from y 63 down, its top 2 under the gravel (z23c's). */
function lavaBand(): (p: Vec3) => Info {
  const air = airBand();
  return (p) => (Math.abs(p.x) <= 2 && Math.abs(p.z) <= 6 && p.y >= 60 && p.y <= 63 ? block("lava") : air(p));
}

/** z23c's place: the saved world (the band fallen) with the band put back as the run walked on it. */
const saved = siteLookup(readSite("23a-z23c-band"));
const BAND: Array<[number, number, number, number]> = [
  [171, 33, 4, 6], [172, 33, 3, 6], [173, 33, 3, 5], [174, 33, 3, 5], [175, 33, 2, 5], [176, 33, 2, 5], [177, 33, 1, 1], [177, 32, 2, 2], [177, 33, 3, 5], [178, 33, 2, 6], [179, 33, 3, 6],
  [180, 33, 4, 6], [181, 33, 4, 7], [182, 33, 4, 7], [183, 32, 4, 7], [184, 32, 4, 7], [185, 32, 4, 7], [186, 32, 4, 7], [187, 32, 5, 7]
];
const bandCells = new Set(BAND.flatMap(([z, y, x0, x1]) => Array.from({ length: x1 - x0 + 1 }, (_, i) => `${x0 + i},${y},${z}`)));
const z23c = (p: Vec3): Info | null => (bandCells.has(`${p.x},${p.y},${p.z}`) ? block("gravel") : saved(p));

const barred = (lookup: (p: Vec3) => Info | null, x: number, y: number, z: number, health = 20): boolean => fightFloorBarred(floatingFallUnder(lookup, new Vec3(x, y, z)), health);

test("23a3: floatingFallUnder: lava, a drop, and 0 for a floor that holds, water, a stack; a drop-down's cells read the same floor", () => {
  assert.equal(floatingFallUnder(lavaBand(), new Vec3(0, 66, 0)), FALL_ONTO_LAVA);
  assert.equal(floatingFallUnder(airBand(), new Vec3(0, 66, 0)), 6, "gravel at 65 over air down to stone at 59");
  assert.equal(floatingFallUnder(airBand(), new Vec3(5, 66, 0)), 0, "the plateau's stone");
  assert.equal(floatingFallUnder(airBand("water"), new Vec3(0, 66, 0)), 0, "water under it");
  // A cell 2 and 3 over the band (a drop-down's cells, the head's): the band's floor; 4 over it: none within the look.
  assert.equal(floatingFallUnder(lavaBand(), new Vec3(0, 67, 0)), FALL_ONTO_LAVA);
  assert.equal(floatingFallUnder(lavaBand(), new Vec3(0, 68, 0)), FALL_ONTO_LAVA);
  assert.equal(floatingFallUnder(lavaBand(), new Vec3(0, 69, 0)), 0);
  // Gravel on gravel over air (weakLayer's reading: the block right under holds it), sand over lava right under it.
  const stack = (p: Vec3): Info => (p.x === 0 && p.z === 0 && (p.y === 65 || p.y === 64) ? block("gravel") : airBand()(p));
  assert.equal(floatingFallUnder(stack, new Vec3(0, 66, 0)), 0);
  const sand = (p: Vec3): Info => (p.y === 65 && p.x === 0 && p.z === 0 ? block("sand") : p.y <= 64 ? block("lava") : block("air"));
  assert.equal(floatingFallUnder(sand, new Vec3(0, 66, 0)), FALL_ONTO_LAVA, "sand right over lava");
  // No floor within the look but lava: the lava's own rule's (nav.ts lavaNeverCost), not this one's.
  assert.equal(floatingFallUnder((p) => block(p.y <= 63 ? "lava" : "air"), new Vec3(0, 66, 0)), 0);
  // An unloaded block under the gravel: not known to be a fall.
  assert.equal(floatingFallUnder((p) => (p.y === 65 ? block("gravel") : p.y === 64 ? block("air") : null), new Vec3(0, 66, 0)), 0);
  // Open past DROP_LOOK.
  assert.equal(floatingFallUnder((p) => block(p.y === 65 && p.x === 0 && p.z === 0 ? "gravel" : "air"), new Vec3(0, 66, 0)), DROP_LOOK + 1);
});

test("23a3: fightFloorBarred: over lava at any health; a drop from unsafeDrop on; 0 never", () => {
  for (const health of [20, 8, 1]) assert.equal(fightFloorBarred(FALL_ONTO_LAVA, health), true);
  assert.equal(unsafeDrop(20), 18);
  assert.equal(fightFloorBarred(6, 20), false);
  assert.equal(fightFloorBarred(6, 9), false, "unsafeDrop(9) is 7");
  assert.equal(fightFloorBarred(6, 8.9), true, "unsafeDrop(8.9) is 6");
  assert.equal(fightFloorBarred(DROP_LOOK + 1, 20), true);
  assert.equal(fightFloorBarred(3, 1), false, "a drop of 3 hurts nothing");
  assert.equal(fightFloorBarred(0, 1), false);
});

test("23a3: floatingFallUnder with fightFloorBarred is fallingFloorUnder's first reading (wide false) wherever a body stands", () => {
  const places: Array<[string, (p: Vec3) => Info | null, Vec3[]]> = [
    ["air band", airBand(), cells(-5, 5, 64, 67, -7, 7)],
    ["lava band", lavaBand(), cells(-5, 5, 64, 67, -7, 7)],
    ["z23c", z23c, cells(-4, 10, 31, 36, 164, 190)]
  ];
  let compared = 0;
  for (const [name, lookup, list] of places) {
    for (const cell of list) {
      const under = lookup(cell.offset(0, -1, 0));
      const here = lookup(cell);
      if (under?.boundingBox !== "block" || here?.boundingBox !== "empty") continue;
      for (const health of [20, 12, 9, 8.9, 4]) {
        const old = fallingFloorUnder(lookup as never, cell, health, false) !== null;
        assert.equal(barred(lookup, cell.x, cell.y, cell.z, health), old, `${name} ${cell} at ${health}`);
        compared += 1;
      }
    }
  }
  assert.ok(compared > 500, `compared ${compared}`);
});

function cells(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Vec3[] {
  const out: Vec3[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) out.push(new Vec3(x, y, z));
  return out;
}

test("23a3: z23c's place: the band's cells barred, the ridge, the cobblestone and the cell by the pit not; the cobblestone out of the plan's reach", () => {
  // The drill's zombies (enderGravel23a.itest.ts HAND_MOBS) and where z23c's hunt began: band cells over the lava.
  for (const [x, z] of [[5, 179], [6, 178], [4, 177], [2, 175], [2, 176], [3, 174]]) assert.equal(barred(z23c, x, 34, z), true, `(${x}, 34, ${z})`);
  // (1, 33, 177): the band's lone cell west of the cobblestone, the edge the review's blows carried the bot over.
  assert.equal(barred(z23c, 1, 34, 177), true);
  // The ridge 23a2's step goes to, the cobblestone over (2, 32, 177), the netherrack's gravel and the cell by the pit (1, 33, 176).
  for (const [x, y, z] of [[2, 34, 174], [2, 34, 173], [2, 34, 177], [1, 33, 176], [0, 33, 174]]) assert.equal(barred(z23c, x, y, z), false, `(${x}, ${y}, ${z})`);
  // The cobblestone's ways in: from the ridge over (2, 34, 175) and (2, 34, 176); from (1, 33, 176) on the diagonal, both its
  // side cells ((2, 34, 176) and (1, 34, 177)) barred: no way to it the plan allows.
  for (const [x, z] of [[2, 175], [2, 176], [1, 177], [3, 177], [3, 176], [3, 178], [2, 178]]) assert.equal(barred(z23c, x, 34, z), true, `(${x}, 34, ${z})`);
  // A drop-down onto the band's lower part (y 32 from z 183): read from the drop's cells over it.
  assert.equal(barred(z23c, 5, 34, 183), true);
});

test("23a3: fightFloorNear: on the band, beside it, and the ridge's far side that holds", () => {
  assert.equal(fightFloorNear(z23c, { x: 5.5, y: 34, z: 179.5 }, 20), "a floor of gravel over lava under it at (5, 33, 179)");
  // The cobblestone between band cells: beside it.
  assert.match(fightFloorNear(z23c, { x: 2.5, y: 34, z: 177.5 }, 20) ?? "", /^a floor of gravel over lava beside it at /);
  // The cell by the pit, one lower: the band one up beside it.
  assert.match(fightFloorNear(z23c, { x: 1.5, y: 33, z: 176.5 }, 20) ?? "", /beside it at \((2, 33, 176|1, 33, 177|2, 33, 175)\)/);
  // North on the ridge, the band out of its 9 columns.
  assert.equal(fightFloorNear(z23c, { x: 0.5, y: 34, z: 169.5 }, 20), null);
  // Over plain air: a drop of 6, outlived at 20, not at 8.
  assert.equal(fightFloorNear(airBand(), { x: 0.5, y: 66, z: 0.5 }, 20), null);
  assert.equal(fightFloorNear(airBand(), { x: 0.5, y: 66, z: 0.5 }, 8), "a floor of gravel over a drop of 6 under it at (0, 65, 0)");
  // A zombie in a jump (its feet 1.2 over the band): the same floor.
  assert.equal(fightFloorNear(lavaBand(), { x: 0.5, y: 67.2, z: 0.5 }, 20), "a floor of gravel over lava under it at (0, 65, 0)");
});

test("23a3: fightWaitFor: the bot on the ridge waits for a zombie on or beside the band; not for a shooter, not from the band", () => {
  const ridge = { x: 2.5, y: 34, z: 174.5 };
  const zombie = { name: "zombie", position: { x: 5.5, y: 34, z: 179.5 } };
  assert.equal(fightWaitFor(z23c, ridge, zombie, 20), "zombie: a floor of gravel over lava under it at (5, 33, 179)");
  assert.match(fightWaitFor(z23c, ridge, { name: "zombie", position: { x: 2.5, y: 34, z: 177.5 } }, 20) ?? "", /^zombie: a floor of gravel over lava beside it/);
  // A shooter does not come: the chase (the plan keeps it off the band).
  assert.equal(fightWaitFor(z23c, ridge, { name: "skeleton", position: zombie.position }, 20), null);
  assert.equal(fightWaitFor(z23c, ridge, { name: "piglin", heldItem: { name: "crossbow" }, position: zombie.position }, 20), null);
  assert.match(fightWaitFor(z23c, ridge, { name: "piglin", heldItem: { name: "golden_sword" }, position: zombie.position }, 20) ?? "", /^piglin: /);
  // The bot on the band itself (where z23c's hunt began): no wait, the chase (23a2's step off comes first).
  assert.equal(fightWaitFor(z23c, { x: 4.4, y: 34, z: 177.4 }, zombie, 20), null);
  // On the ridge's east side, the box over the band's column (3, 33, 174) but the feet's cell (2, 34, 174) over the netherrack's
  // gravel that holds: it waits (the plan's node); a step further, the feet's cell over the band: no wait.
  assert.match(fightWaitFor(z23c, { x: 2.9, y: 34, z: 174.5 }, zombie, 20) ?? "", /^zombie: /);
  assert.equal(fightWaitFor(z23c, { x: 3.1, y: 34, z: 174.5 }, zombie, 20), null);
  // A zombie on the ridge's far side: the chase.
  assert.equal(fightWaitFor(z23c, ridge, { name: "zombie", position: { x: 0.5, y: 34, z: 169.5 } }, 20), null);
});
