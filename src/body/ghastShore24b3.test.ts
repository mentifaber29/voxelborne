// Round 24b3 (docs/phases/24b3.md; z24c, snap-0fa94fb2, 107.8 min, the Nether; 24b's open points 1 and 4).
// Part 1 (lavaBridge.ts ghastSearchKnobs.back): the walk's way round is not searched where a ghast fired at the bot within 5 s and
// its burst's push carries the bot over a deadly edge (searchStandUnderFire); the walk goes back along its trail to the first stand
// clear of it (shoreOnTrail with ghastDodge.ts backStandClear) and searches from there. In z24c the search stood the bot 4 s on
// the end of its own bridge, one block wide over the lava sea, 2.4 s after a ghast's fireball; the second threw it off.
// Part 2 (lavaEscape.ts lipReachKnobs.reach): escape_lava's edge way takes no lip whose underside the eyes do not come within a
// player's reach of on the lip's way (lipReach). In 24b's drill (line rep 5, before the lid) the bot sank to (-72, 27, 195) and the
// edge way chose the lip at (-72, 31, 191), its underside 5.2 and 5.4 from the eyes: the bot died at its foot.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { backStandClear } from "./ghastDodge";
import { searchStandUnderFire, shoreOnTrail, SEARCH_FIRING_MS, ghastSearchKnobs } from "./lavaBridge";
import { edgeSpot, lipReach, lipReachKnobs, planWays } from "./lavaEscape";
import { BLOCK_INTERACTION_RANGE } from "./vanilla";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string };
const cell = (name: string): Cell => ({ name, boundingBox: ["air", "lava", "water", "fire"].includes(name) ? "empty" : "block" });
const resistance = (name: string): number => (/stone|cobble|basalt|blackstone|deepslate|bedrock/.test(name) ? 6 : 0.4);

/**
 * A lava sea (lava at y 2 and 3, bedrock under) with a stone shore east of x 6 (floor y 4, feet 5) and a bridge of cobblestone one
 * block wide west from it along z 0 (x -10 to 5, floor y 4): the bridge's end is 2 over the lava, as z24c's.
 */
function sea(): (p: Vec3) => Cell {
  return (p) => {
    if (p.y <= 1) return cell("bedrock");
    if (p.y <= 3) return cell(p.x >= 6 ? "stone" : "lava");
    if (p.y === 4) return cell(p.x >= 6 || (p.z === 0 && p.x >= -10) ? (p.x >= 6 ? "stone" : "cobblestone") : "air");
    return cell("air");
  };
}
/** The ghast's eyes, south of the bridge and above it: its burst's push goes north, off the bridge. */
const EYES = { x: 2, y: 16, z: 30 };
/** The walk's trail from the shore (x 9) west along the bridge to x -5, a point a block, the newest last. */
const walked = (): Array<{ x: number; y: number; z: number }> => Array.from({ length: 15 }, (_, i) => ({ x: 9.5 - i, y: 5, z: 0.5 }));
const END = { x: -5.5, y: 5, z: 0.5 };

test("24b3: a ghast's shot 2.4 s ago whose push carries the bot off its bridge is a stand for no search", () => {
  const why = searchStandUnderFire(sea(), END, { eyes: EYES, agoMs: 2400 }, 20, true);
  assert.match(why ?? "", /a ghast's shot at the bot 2\.4 s ago \(from 2, 16, 30\), its burst's push carrying the bot over a deadly edge here/);
});

test("24b3: no stand for no search with the knob off, no shot, a shot older than 5 s, or a stand the push leaves on the ground", () => {
  assert.equal(searchStandUnderFire(sea(), END, { eyes: EYES, agoMs: 2400 }, 20, false), null, "the knob off: the line");
  assert.equal(searchStandUnderFire(sea(), END, null, 20, true), null, "no shot");
  assert.equal(searchStandUnderFire(sea(), END, { eyes: EYES, agoMs: SEARCH_FIRING_MS + 1 }, 20, true), null, "older than 5 s");
  assert.equal(searchStandUnderFire(sea(), { x: 12.5, y: 5, z: 0.5 }, { eyes: EYES, agoMs: 2400 }, 20, true), null, "on the wide shore");
  assert.equal(ghastSearchKnobs.back, true, "on by default");
});

test("24b3: back along the trail the first stand clear of the push is the shore's first block, beside the bridge's last point", () => {
  const at = sea();
  const shore = shoreOnTrail(at, END, walked(), backStandClear(at, resistance, EYES, 20));
  assert.ok(shore, "a stand on the trail");
  assert.deepEqual([shore.cell.x, shore.cell.y, shore.cell.z], [6, 5, 0]);
  assert.equal(shore.along, 11);
});

test("24b3: a stand the trail has no point in, beside one of its points, is found (the trail keeps a point a block moved)", () => {
  const at = sea();
  // The way back came by (6, 5, 1) and (5, 5, 0): no point in (6, 5, 0), the one stand that fits.
  const trail = [{ x: 7.5, y: 5, z: 1.5 }, { x: 6.4, y: 5, z: 1.3 }, { x: 5.4, y: 5, z: 0.5 }, { x: 4.4, y: 5, z: 0.5 }, { x: 3.4, y: 5, z: 0.5 }];
  const shore = shoreOnTrail(at, { x: 2.4, y: 5, z: 0.5 }, trail, (c) => c.x === 6 && c.z === 0);
  assert.ok(shore, "the stand beside the point");
  assert.deepEqual([shore.cell.x, shore.cell.y, shore.cell.z], [6, 5, 0]);
  assert.equal(shore.along, 3);
});

test("24b3: none back along the trail within its reach, past a jump in it (a teleport), or with only the bridge walked", () => {
  const at = sea();
  const clear = backStandClear(at, resistance, EYES, 20);
  assert.equal(shoreOnTrail(at, END, walked(), clear, 8), null, "the shore 11 back, the reach 8");
  const jumped = [{ x: 12.5, y: 5, z: 0.5 }, ...walked().slice(8)];
  assert.equal(shoreOnTrail(at, END, [jumped[0], { x: 200, y: 70, z: 200 }, ...jumped.slice(1)], clear), null, "the trail broken by a teleport");
  assert.equal(shoreOnTrail(at, END, walked().slice(6), clear), null, "only the bridge walked (24b's search case: set at the shore's end)");
});

test("24b3: a point taken in the air on the step up (the bridge a block over the shore) is looked at one lower too", () => {
  // The shore at feet 5 east of x 6; a bridge one higher (its top at y 5, feet 6) west of it along z 0, over the lava.
  const at = (p: Vec3): Cell => {
    if (p.y <= 1) return cell("bedrock");
    if (p.y <= 3) return cell(p.x >= 6 ? "stone" : "lava");
    if (p.y === 4) return cell(p.x >= 6 || (p.z === 0 && p.x >= -10) ? (p.x >= 6 ? "stone" : "cobblestone") : "air");
    if (p.y === 5) return cell(p.z === 0 && p.x >= -10 && p.x <= 5 ? "cobblestone" : "air");
    return cell("air");
  };
  // The way back: along the bridge (feet 6), then the step down taken at y 5.9 over (6, 5, 0) and the one beside it.
  const trail = [{ x: 6.6, y: 5.9, z: 0.5 }, { x: 5.4, y: 6, z: 0.5 }, { x: 4.4, y: 6, z: 0.5 }, { x: 3.4, y: 6, z: 0.5 }];
  const fits = (c: Vec3): boolean => c.x === 6 && c.y === 5 && c.z === 0;
  const shore = shoreOnTrail(at, { x: 2.4, y: 6, z: 0.5 }, trail, fits);
  assert.ok(shore, "the shore's cell under the point in the air");
  assert.deepEqual([shore.cell.x, shore.cell.y, shore.cell.z], [6, 5, 0]);
});

test("24b3: the trail's points in the bot's own cell or within a block of it are passed", () => {
  const at = sea();
  const trail = [{ x: 7.5, y: 5, z: 0.5 }, { x: 7.2, y: 5, z: 0.5 }];
  assert.equal(shoreOnTrail(at, { x: 7.4, y: 5, z: 0.5 }, trail, () => true), null);
});

// ---- part 2: the lip's reach, on z24c's place (24b's fixture) -----------------------------------------------------------------

const z24c = siteLookup(readSite("24b-z24c-bridge")) as unknown as Parameters<typeof lipReach>[0];
const SPOT = new Vec3(-72, 31, 192);
const LIP = new Vec3(-72, 31, 191);

test("24b3: from 24b's line rep 5 the lip at (-72, 31, 191) is beyond a player's reach on its way; from z24c's own place within it", () => {
  const deep = lipReach(z24c, { x: -71.3, y: 27.6, z: 195.9 }, SPOT, LIP);
  const run = lipReach(z24c, { x: -71.5, y: 29.1, z: 196.1 }, SPOT, LIP);
  assert.ok(deep > BLOCK_INTERACTION_RANGE, `rep 5's: ${deep.toFixed(2)}`);
  assert.ok(run <= BLOCK_INTERACTION_RANGE, `z24c's: ${run.toFixed(2)}`);
  assert.ok(Math.abs(deep - 4.77) < 0.05 && Math.abs(run - 3.93) < 0.05, `${deep.toFixed(2)}, ${run.toFixed(2)}`);
});

test("24b3: the edge way from 24b's line rep 5 takes the wall at (-75, 31, 192), not the lip beyond reach; the knob off takes the lip", () => {
  const feet = new Vec3(-72, 27, 195);
  const here = { x: -71.3, y: 27.6, z: 195.9 };
  try {
    lipReachKnobs.reach = false;
    const line = edgeSpot(z24c, feet, here, 6);
    assert.ok(line?.lip, "the line: a lip");
    assert.deepEqual([line.spot.x, line.spot.y, line.spot.z, line.lip.x, line.lip.y, line.lip.z], [-72, 31, 192, -72, 31, 191]);
    lipReachKnobs.reach = true;
    const fix = edgeSpot(z24c, feet, here, 6);
    assert.ok(fix, "the fix: an edge");
    assert.equal(fix.lip, null);
    assert.deepEqual([fix.spot.x, fix.spot.y, fix.spot.z], [-75, 31, 192]);
  } finally {
    lipReachKnobs.reach = true;
  }
});

test("24b3: at z24c's own place (-72, 29, 196) the ways are the same with the knob on and off: the walk first, the lip within reach", () => {
  const feet = new Vec3(-72, 29, 196);
  const here = { x: -71.5, y: 29.1, z: 196.1 };
  const ways = (on: boolean) => {
    lipReachKnobs.reach = on;
    try {
      return planWays(z24c as never, feet, { blocks: true, maxPillar: 3, digMs: () => 800, dimension: "the_nether", pearls: 0, here, standTop: null }).map((w) => JSON.stringify(w));
    } finally {
      lipReachKnobs.reach = true;
    }
  };
  const line = ways(false);
  assert.deepEqual(ways(true), line);
  assert.match(line[0], /"kind":"walk"/);
  assert.match(line[1], /"lip":\{"x":-72,"y":31,"z":191\}/);
});

/** A lava pool (lava y 0 to 6, its top 7) in stone, x and z 0 to 9; over the lava at (4, 6, 0) a block: a lip on the north side. */
function pool(): (p: Vec3) => Cell {
  return (p) => {
    const inside = p.x >= 0 && p.x <= 9 && p.z >= 0 && p.z <= 9;
    if (p.y < 0) return cell("stone");
    if (inside && p.y <= 6) return cell("lava");
    if (p.x === 4 && p.z === 0 && p.y === 7) return cell("stone");
    if (!inside && p.y <= 6) return cell("stone");
    return cell("air");
  };
}

test("24b3: lipReach: the eyes at the lava's top reach the lip's underside; sunk deep under it they do not", () => {
  const at = pool();
  const spot = new Vec3(4, 7, 1);
  const lip = new Vec3(4, 6, 0);
  const near = lipReach(at, { x: 4.5, y: 5.6, z: 2.5 }, spot, lip);
  const deep = lipReach(at, { x: 4.5, y: 1, z: 4.5 }, spot, lip);
  assert.ok(near <= BLOCK_INTERACTION_RANGE, `near: ${near.toFixed(2)}`);
  assert.ok(deep > BLOCK_INTERACTION_RANGE, `deep: ${deep.toFixed(2)}`);
  assert.ok(deep < Infinity);
});

test("24b3: lipReach: eyes that never come under the lip's underside on the way are never in reach of it", () => {
  assert.equal(lipReach(pool(), { x: 4.5, y: 6.9, z: 2.5 }, new Vec3(4, 7, 1), new Vec3(4, 3, 0), 0), Infinity);
});
