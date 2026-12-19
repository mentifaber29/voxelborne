// Round held1 (docs/phases/held1.md): the pure decisions of the held flight in a shooter's fire (heldShooter.ts): which shooters
// it is in the fire of (heldFire), 19c's up rule only below ground (heldUpFrom), the cell out of their sight (pickOutOfSight),
// and the case on its place: the review's hold on a birch's top at 17a's outpost (the fixture 17a-z17b-s2-outpost as a world,
// its rays), where the plain pick under 19c's up rule found no refuge and the pick out of the pillager's sight finds one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { caveCellTest, inCaveAt } from "./bareCave";
import { awayFromShooters } from "./caveFlight";
import { awayBar } from "./fleeAway";
import { HELD_MIN_ACROSS, HELD_SAFE, fireWords, heldFire, heldUpFrom, pickOutOfSight } from "./heldShooter";
import { pickRefuge, reachableCells } from "./reflexes";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";
import { WITCH_HIDE_RANGE, witchesSightOf } from "./witchWays";

const shooter = (id: number, sees: boolean, inReach: boolean): { id: number; name: string; distance: number; sees: boolean; inReach: boolean } => ({ id, name: "pillager", distance: 7, sees, inReach });

test("held1 heldFire: the shooters in sight that aim at the bot (within their reach) or hit it lately, none with a striker near or switched off", () => {
  const list = [shooter(1, true, true), shooter(2, true, false), shooter(3, false, true), shooter(4, false, false)];
  assert.deepEqual(
    heldFire(list, new Set(), 0, true).map((s) => s.id),
    [1]
  );
  // One beyond its reach that hit the bot counts; one out of sight never (out of its fire already).
  assert.deepEqual(
    heldFire(list, new Set([2, 3]), 0, true).map((s) => s.id),
    [1, 2]
  );
  // A striker near: the hold's answers for a mob at hand (17e, 19c, 22e) as before.
  assert.deepEqual(heldFire(list, new Set([2]), 1, true), []);
  assert.deepEqual(heldFire(list, new Set([2]), 0, false), []);
});

test("held1 heldUpFrom: 19c's up rule below ground only", () => {
  assert.equal(heldUpFrom(true, 41), 41);
  assert.equal(heldUpFrom(false, 82), undefined);
});

test("held1 fireWords: at most three, the rest counted", () => {
  assert.equal(fireWords([{ name: "pillager", distance: 7.26 }]), "pillager 7.3 blocks away");
  const four = [1, 2, 3, 4].map((d) => ({ name: "skeleton", distance: d }));
  assert.equal(fireWords(four), "skeleton 1 blocks away, skeleton 2 blocks away, skeleton 3 blocks away and 1 more");
});

test("held1 pickOutOfSight: out of their sight, across, away, not lower than upFrom, none ruled out, the safest soonest", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const shooters = [{ x: 8.5, z: 0.5 }];
  const cell = (x: number, z: number, steps: number, y = 64): { x: number; y: number; z: number; steps: number } => ({ x, y, z, steps });
  const cells = [
    cell(1, 0, 1), // too near across
    cell(-6, 0, 6), // in sight (below)
    cell(-4, 3, 6), // out of sight, nearer the shooter than the far one
    cell(-10, 4, 12), // out of sight, the far one
    cell(12, 0, 12), // past the shooter
    cell(3, 3, 4), // nearer the shooter than the bot is
    cell(-9, -4, 10, 63) // out of sight, a block lower
  ];
  const seen = new Set(["-6,64,0"]);
  const sight = (c: { x: number; y: number; z: number }): number => (seen.has(`${c.x},${c.y},${c.z}`) ? 5 : Infinity);
  const best = pickOutOfSight(cells, here, shooters, sight);
  assert.ok(best);
  // The lower one: 17.5 off (capped at HELD_SAFE 16) less 2.5 = 13.5; the far one at its height 18.4 off, less 3 = 13.
  assert.deepEqual([best.x, best.y, best.z], [-9, 63, -4]);
  // Below ground (upFrom): not lower than the feet.
  const up = pickOutOfSight(cells, here, shooters, sight, 64);
  assert.deepEqual(up && [up.x, up.y, up.z], [-10, 64, 4]);
  // Ruled out (a leg there got nowhere): the next.
  const next = pickOutOfSight(cells, here, shooters, sight, 64, new Set(["-10,64,4"]));
  assert.deepEqual(next && [next.x, next.y, next.z], [-4, 64, 3]);
  // None out of sight: null. No shooters: null.
  assert.equal(pickOutOfSight(cells, here, shooters, () => 3), null);
  assert.equal(pickOutOfSight(cells, here, [], sight), null);
  // A hot cell (magma, a campfire: walked over, never stood on) is none.
  assert.equal(pickOutOfSight([{ ...cell(-10, 4, 12), hot: true }], here, shooters, sight), null);
  assert.ok(HELD_MIN_ACROSS >= 2 && HELD_SAFE === 16);
});

test("held1 the review's hold on 17a's place: on the birch's top no refuge under 19c's up rule, a cell out of the pillager's sight off it", () => {
  const site = readSite("17a-z17b-s2-outpost");
  const world = siteWorld(site, (_x, y) => (y < 58 ? "minecraft:stone" : "minecraft:air"));
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => {
    const b = world.getBlock(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  const isCave = caveCellTest(lookup);
  const pass = (x: number, y: number, z: number): boolean => !inCaveAt(isCave, lookup, x + 0.5, y, z + 0.5);
  const ray = (from: Vec3, dir: Vec3, range: number): unknown => world.raycast(from, dir, range);
  // The review's hold A (zone1.itest.ts site17a, the fix arm's rep 2, 39.5 to 92.7 s): the feet at y 82 on the birch's leaves
  // (the bot at z 14188.7 stands on the cell south of its own, whose floor is air in the fixture).
  const at = { x: 116.2, y: 82, z: 14188.7 };
  const feet = { x: 116, y: 82, z: 14189 };
  assert.equal(lookup(feet.x, feet.y - 1, feet.z)?.name, "birch_leaves");
  // A pillager 7.3 off on the ground below, seeing the bot.
  const pillager = { x: 109.7, y: 78, z: 14185.4 };
  assert.ok(witchesSightOf(ray as never, [pillager], feet, WITCH_HIDE_RANGE) < 10);
  const bar = awayBar(at, [{ name: "pillager", x: pillager.x, y: pillager.y, z: pillager.z }]);
  const cells = reachableCells(lookup, feet, 2500, 48, { dry: true, pass: (x, y, z) => pass(x, y, z) && !bar(x, y, z) });
  assert.ok(cells.length > 1000);
  // The line: the open flight's plain pick under 19c's up rule (never lower than the feet) finds none: "held".
  assert.equal(pickRefuge(cells, { x: at.x, z: at.z }, [{ position: pillager }], new Set(), undefined, undefined, undefined, feet.y), null);
  // held1: on the surface no up rule, a cell out of its sight, away from it.
  const spot = pickOutOfSight(cells, at, [pillager], (c) => witchesSightOf(ray as never, [pillager], c, WITCH_HIDE_RANGE), heldUpFrom(false, feet.y));
  assert.ok(spot, "a cell out of the pillager's sight");
  assert.equal(witchesSightOf(ray as never, [pillager], spot, WITCH_HIDE_RANGE), Infinity);
  assert.ok(awayFromShooters(at, spot, [pillager]));
  assert.ok(spot.y < feet.y, "off the tree's top");
  assert.ok(spot.steps <= 16, `within a leg's walk (${spot.steps} steps)`);
});
