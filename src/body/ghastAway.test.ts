// 9t: the way out of a ghast's sight (ghastAway.ts) on z9p-s4's place (the fixture 9t-z9p-ghast, read on server 4 after
// the death at 231.94 min: the wedge on the lava sea's west shore, the death's fires in it) and on worlds built in memory.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { cellClearOfFire, type FireLookup } from "./fireWayOut";
import { AWAY_REACH, backAlongTrail, lavaUphill, lavaWithin, outOfSightCell, pathLeavesLine, seenInCell, seesFrom } from "./ghastAway";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromString(state: string, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const cache = new Map<string, Block>();
function make(state: string): Block {
  let b = cache.get(state);
  if (!b) {
    b = BlockFor.fromString(state.includes(":") ? state : `minecraft:${state}`, 0);
    cache.set(state, b);
  }
  return b;
}
const key = (p: { x: number; y: number; z: number }): string => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;

/** A world of netherrack under y 64 and air from 64 up, with `cells` set ("x,y,z" to a state). */
function world(cells: Record<string, string> = {}): FireLookup {
  return (p) => {
    const set = cells[key(p)];
    if (set) return make(set);
    return make(Math.floor(p.y) < 64 ? "netherrack" : "air");
  };
}

/** The run's place as read after the death, netherrack outside the box. */
function place(): FireLookup {
  const inner = siteLookup(readSite("9t-z9p-ghast"));
  return (p) => (inner(p) as unknown as Block | null) ?? make("netherrack");
}

/** The place as the bot came to the dead end (231.32): the death's fires in the wedge out, the dead end's crater filled (the itest's lay). */
function placeEarly(): FireLookup {
  const late = place();
  const crater = (x: number, y: number, z: number): boolean => (y === 36 && x >= 1706 && x <= 1709 && z >= 1462 && z <= 1464) || (x === 1709 && y === 35 && z === 1463);
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    const b = late(p);
    if (crater(x, y, z) && b?.boundingBox !== "block") return make("netherrack");
    if (b && /fire/.test(b.name) && x >= 1688 && x <= 1713 && y >= 32 && y <= 40 && z >= 1460 && z <= 1480) return make("air");
    return b;
  };
}

/** Where the run's client saw the ghast all the 36 s (its feet 1740.5, 32, 1459.5), its eyes 2.6 up. */
const GHAST_EYES = new Vec3(1740.5, 34.6, 1459.5);

test("seesFrom: open air seen through, a block wall not, lava and fire seen through (the game's line of sight: collision shapes, no fluids)", () => {
  const eyes = new Vec3(0.5, 70.5, 0.5);
  const target = new Vec3(10.5, 70.5, 0.5);
  assert.equal(seesFrom(world(), eyes, target), true);
  assert.equal(seesFrom(world({ "5,70,0": "netherrack" }), eyes, target), false);
  assert.equal(seesFrom(world({ "5,70,0": "lava" }), eyes, target), true);
  assert.equal(seesFrom(world({ "5,70,0": "fire" }), eyes, target), true);
  // A bottom slab in the cell: a ray through its upper half passes, one through the lower half not.
  assert.equal(seesFrom(world({ "5,70,0": "nether_brick_slab[type=bottom]" }), new Vec3(0.5, 70.75, 0.5), new Vec3(10.5, 70.75, 0.5)), true);
  assert.equal(seesFrom(world({ "5,70,0": "nether_brick_slab[type=bottom]" }), new Vec3(0.5, 70.25, 0.5), new Vec3(10.5, 70.25, 0.5)), false);
  // Diagonal through a corner block.
  assert.equal(seesFrom(world({ "3,73,3": "netherrack" }), new Vec3(0.5, 70.5, 0.5), new Vec3(6.5, 76.5, 6.5)), false);
});

test("the run's place: the ghast's eyes see the bot at every spot of its 36 s at the dead end (the shore in its sight)", () => {
  const lookup = place();
  for (const p of [new Vec3(1707.5, 37, 1465.2), new Vec3(1707.5, 36, 1468.6), new Vec3(1706.5, 36, 1471.5), new Vec3(1705.5, 36, 1471.4), new Vec3(1706.5, 36, 1474.5)]) {
    assert.equal(seenInCell(lookup, GHAST_EYES, p.floored(), p.y), true, `seen at ${p}`);
  }
});

for (const [name, lookupOf, spots] of [
  ["as left at the death (its fires in the wedge)", place, [new Vec3(1707.5, 37, 1465.2), new Vec3(1707.5, 36, 1468.6), new Vec3(1706.5, 36, 1471.5)]],
  ["as the bot came to the dead end", placeEarly, [new Vec3(1707.9, 37, 1463.5), new Vec3(1707.5, 37, 1465.2), new Vec3(1706.5, 36, 1474.5)]]
] as const) {
  test(`the run's place ${name}: from the spots of the steps aside, ground out of the ghast's sight within the reach, clear of fire, 3 from lava, the way through no fire and by no lava`, () => {
    const lookup = lookupOf();
    for (const here of spots) {
      const away = outOfSightCell(lookup, here, GHAST_EYES, { health: 12 });
      assert.ok(away, `from ${here}: a cell`);
      const { cell, cost, path } = away;
      assert.ok(cost <= AWAY_REACH, `from ${here}: ${cost} by the walk`);
      assert.equal(seenInCell(lookup, GHAST_EYES, cell, cell.y), false, `from ${here}: ${cell} out of its sight`);
      assert.ok(cellClearOfFire(lookup, cell), `from ${here}: ${cell} clear of fire`);
      assert.equal(lavaWithin(lookup, cell, 3), false, `from ${here}: ${cell} 3 from lava`);
      assert.equal(lavaUphill(lookup, cell), false, `from ${here}: ${cell} no lava within 8 at or over its feet`);
      assert.deepEqual(path[path.length - 1], cell);
      for (const c of path) {
        assert.ok(!/fire/.test(lookup(c)?.name ?? "") && !/fire/.test(lookup(c.offset(0, 1, 0))?.name ?? ""), `from ${here}: no fire in ${c} on the way`);
        assert.equal(lavaWithin(lookup, c, 1, 1), false, `from ${here}: ${c} on the way beside no lava`);
      }
    }
  });
}

test("on open ground in the ghast's sight all round: no cell out of its sight (the caller's rule stands)", () => {
  // A flat floor at y 64 (the bot's feet), the ghast 30 off and 4 up.
  const flat: FireLookup = (p) => make(Math.floor(p.y) < 64 ? "netherrack" : "air");
  assert.equal(outOfSightCell(flat, new Vec3(0.5, 64, 0.5), new Vec3(30.5, 70.6, 0.5), { health: 20 }), null);
});

test("behind a wall: the nearest cell behind it, not one in sight, the way round its end", () => {
  // A wall 3 high from z -6 to 6 at x 3, the ghast east at x 30: the cells west of the wall are hidden only near it.
  const cells: Record<string, string> = {};
  for (let z = -6; z <= 6; z++) for (let y = 64; y <= 66; y++) cells[`3,${y},${z}`] = "netherrack";
  const lookup = world(cells);
  const eyes = new Vec3(30.5, 66.6, 0.5);
  const away = outOfSightCell(lookup, new Vec3(6.5, 64, 0.5), eyes, { health: 20 });
  assert.ok(away);
  assert.ok(away.cell.x <= 2, `west of the wall: ${away.cell}`);
  assert.equal(seenInCell(lookup, eyes, away.cell, 64), false);
  assert.ok(away.path.some((c) => Math.abs(c.z) >= 7), "round the wall's end");
});

test("no cell by lava: ground out of sight with lava within 3 is passed over for one farther", () => {
  const cells: Record<string, string> = {};
  for (let z = -6; z <= 6; z++) for (let y = 64; y <= 66; y++) cells[`3,${y},${z}`] = "netherrack";
  // Lava in the floor just west of the wall's middle.
  for (let z = -2; z <= 2; z++) cells[`1,63,${z}`] = "lava";
  const lookup = world(cells);
  const away = outOfSightCell(lookup, new Vec3(6.5, 64, 0.5), new Vec3(30.5, 66.6, 0.5), { health: 20 });
  assert.ok(away);
  assert.equal(lavaWithin(lookup, away.cell, 3), false, `${away.cell}`);
});

test("not downhill of lava: the dip out of sight 7 across and 6 under a lava pool passed over for ground above it (the run's place: the pool at 1691,42,1481 over the dip at 1698,36,1474)", () => {
  const lookup = placeEarly();
  assert.equal(seenInCell(lookup, GHAST_EYES, new Vec3(1698, 36, 1474), 36), false, "the dip is out of the ghast's sight");
  assert.equal(lavaWithin(lookup, new Vec3(1698, 36, 1474), 3), false, "and 3 from lava");
  assert.equal(lavaUphill(lookup, new Vec3(1698, 36, 1474)), true, "but the pool uphill within 8");
  const away = outOfSightCell(lookup, new Vec3(1706.5, 36, 1474.5), GHAST_EYES, { health: 20 });
  assert.ok(away && !(away.cell.x === 1698 && away.cell.z === 1474), `not the dip: ${away?.cell}`);
  // Built: a pool 8 across and 3 up rules a cell out, one 9 across or under the feet not.
  assert.equal(lavaUphill(world({ "8,67,0": "lava" }), new Vec3(0, 64, 0)), true);
  assert.equal(lavaUphill(world({ "9,67,0": "lava" }), new Vec3(0, 64, 0)), false);
  assert.equal(lavaUphill(world({ "3,63,0": "lava" }), new Vec3(0, 64, 0)), false);
});

test("back along the way it came: the farthest point of the trail within reach that is clear, not one by lava or in fire", () => {
  const lookup = world({ "-15,63,0": "lava", "-12,64,0": "fire" });
  // 20 off: past the reach (16); 15: lava under it; 12: in the fire; 10: clear (the one); 7: clear, nearer; 3: too near.
  const trail = [-20, -15, -12, -10, -7, -3].map((x) => ({ x: x + 0.5, y: 64, z: 0.5 }));
  const back = backAlongTrail(lookup, { x: 0.5, y: 64, z: 0.5 }, trail, 20);
  assert.deepEqual(back && [back.x, back.y, back.z], [-10, 64, 0]);
  assert.equal(backAlongTrail(lookup, { x: 0.5, y: 64, z: 0.5 }, [{ x: -2.5, y: 64, z: 0.5 }], 20), null, "nothing 6 or more off");
  // 10v: what `accept` refuses is passed over (beside a program at a deadly edge: a floor a burst takes, a push over the edge).
  const nearer = backAlongTrail(lookup, { x: 0.5, y: 64, z: 0.5 }, trail, 20, 16, (c) => c.x !== -10);
  assert.ok(nearer && nearer.x !== -10 && nearer.x <= -6, `the next back: ${nearer}`);
  assert.equal(backAlongTrail(lookup, { x: 0.5, y: 64, z: 0.5 }, trail, 20, 16, () => false), null);
});

test("pathLeavesLine: a way across the fireball's line leaves it before the burst, one along it does not", () => {
  const shot = { from: new Vec3(30.5, 65, 0.5), dir: new Vec3(-1, 0, 0), eta: 1.5 };
  const across = [1, 2, 3, 4].map((z) => new Vec3(0, 64, z));
  const along = [1, 2, 3, 4, 5, 6].map((x) => new Vec3(-x, 64, 0));
  assert.equal(pathLeavesLine({ x: 0.5, y: 64, z: 0.5 }, across, shot), true);
  assert.equal(pathLeavesLine({ x: 0.5, y: 64, z: 0.5 }, along, shot), false);
  // Across, but too late: a burst due at once.
  assert.equal(pathLeavesLine({ x: 0.5, y: 64, z: 0.5 }, across, { ...shot, eta: 0.4 }), false);
});
