// Round cover1 (docs/phases/cover1.md): take_cover's way back never toward the danger (coverBack.ts), the pure decisions.
import assert from "node:assert/strict";
import { test } from "node:test";
import { COVER_AWAY_GAIN, COVER_BACK_MIN, COVER_BACK_SLACK, backTowardFrom, coverBar, gainFrom, pickAwayCells, towardWords, wallInBody, wayNearer } from "./coverBack";
import type { AwayMob } from "./fleeAway";

// cm4gd-03 at take_cover's start (87.2 min): the bot, the blaze that shot it, the two wither skeletons by its trail.
const HERE = { x: -17.9, y: 79, z: 27.8 };
const BLAZE = { x: -42.6, y: 82.8, z: 73.8 };
const WITHERS: AwayMob[] = [
  { name: "wither_skeleton", x: -7.3, y: 82, z: 40.7 },
  { name: "wither_skeleton", x: 0.5, y: 82, z: 38.7 }
];
/** The run's trail, a point a block: north along x -13.5 from z 66 to z 43 (the states at -26.4 s and -21.3 s), then north-west to the bot. */
function runTrail(): Array<{ x: number; y: number; z: number }> {
  const trail: Array<{ x: number; y: number; z: number }> = [];
  for (let z = 66; z > 43; z--) trail.push({ x: -13.5, y: z > 55 ? 77 : 79, z: z + 0.5 });
  for (let i = 0; i <= 15; i++) trail.push({ x: -13.5 - (4.4 * i) / 15, y: 79, z: 43.5 - (15.7 * i) / 15 });
  return trail;
}
const across = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

test("cm4gd-03: the way back the line walked leads toward the blaze from its first step", () => {
  const trail = runTrail().slice(-40);
  // The line's point: the oldest of the last 40 at least 6 off, 13 nearer the blaze than the bot stood.
  const line = trail.find((p) => across(p, HERE) >= COVER_BACK_MIN)!;
  assert.ok(across(line, BLAZE) < across(HERE, BLAZE) - 10, `the line's point ${JSON.stringify(line)} is nearer the blaze`);
  const cut = backTowardFrom(HERE, trail, [BLAZE], []);
  assert.ok(cut, "toward the blaze");
  assert.equal(cut.shooter, 0);
  assert.equal(cut.mob, null);
  // Every point after the cut is within the slack of where the bot stands: none 6 off, so no way back is left.
  const kept = trail.slice(cut.index + 1);
  assert.equal(kept.find((p) => across(p, HERE) >= COVER_BACK_MIN), undefined);
  assert.equal(towardWords(cut, HERE, "blaze"), "the blaze");
});

test("cm4gd-03 without the blaze: the trail passes the wither skeleton 7 off, cut there, the way back before it kept", () => {
  const trail = runTrail().slice(-40);
  const cut = backTowardFrom(HERE, trail, [], WITHERS);
  assert.ok(cut, "toward the wither skeleton");
  assert.equal(cut.mob?.name, "wither_skeleton");
  assert.equal(cut.shooter, null);
  const at = trail[cut.index];
  assert.ok(across(at, WITHERS[0]) < 7.6, `the cut's point ${JSON.stringify(at)} is within 22e2's keep of it`);
  // The points after the cut are a way back: the oldest of them 6 or more off and no nearer than 7.5 to either.
  const kept = trail.slice(cut.index + 1).find((p) => across(p, HERE) >= COVER_BACK_MIN);
  assert.ok(kept, "a shorter way back is left");
  assert.ok(WITHERS.every((m) => across(kept, m) >= 7.4));
  assert.equal(towardWords(cut, HERE, "blaze"), "wither_skeleton 17 blocks away");
});

test("a way back away from the shooter is kept whole", () => {
  // The bot came from the north, the blaze shoots from the south: every point back is farther from it.
  const here = { x: 0.5, y: 64, z: 0.5 };
  const trail = Array.from({ length: 40 }, (_, i) => ({ x: 0.5, y: 64, z: -40 + i + 0.5 }));
  assert.equal(backTowardFrom(here, trail, [{ x: 0.5, z: 30 }], []), null);
});

test("a way back across the shooter's line, no nearer it than the slack, is kept; the other shooters count", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const shooter = { x: 0.5, z: 30 };
  // Came from the east: each point a little farther from a shooter 30 south.
  const east = Array.from({ length: 30 }, (_, i) => ({ x: 30 - i + 0.5, y: 64, z: 0.5 }));
  assert.equal(backTowardFrom(here, east, [shooter], []), null);
  // A second shooter east (coverFrom's alsoFrom): the same way leads toward it.
  const cut = backTowardFrom(here, east, [shooter, { x: 40, z: 0.5 }], []);
  assert.ok(cut);
  assert.equal(cut.shooter, 1);
  assert.equal(towardWords(cut, here, "skeleton"), "another shooter");
});

test("the slack: a trail's wobble toward the shooter is no way toward it, three blocks nearer is", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const shooter = { x: 0.5, z: 30 };
  // The last point 1.5 nearer the shooter than the bot (a hit's push carried the bot on), the trail then leading away east.
  const wobble = [...Array.from({ length: 20 }, (_, i) => ({ x: 20 - i + 0.5, y: 64, z: 0.5 })), { x: 0.5, y: 64, z: 2 }];
  assert.ok(1.5 < COVER_BACK_SLACK);
  assert.equal(backTowardFrom(here, wobble, [shooter], []), null);
  assert.equal(wayNearer(here, { x: 0.5, z: 2 }, shooter), false);
  assert.equal(wayNearer(here, { x: 0.5, z: 3.6 }, shooter), true);
  // 13w's reading with its own slack: the same function.
  assert.equal(wayNearer(here, { x: 0.5, z: 2 }, shooter, 0.5), true);
});

test("a trail that first leads away and then turns toward the shooter: cut at the turn", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const shooter = { x: 0.5, z: 30 };
  // Oldest first: from the south-east (toward the shooter) up to (10, 0), then west to the bot.
  const trail = [...Array.from({ length: 10 }, (_, i) => ({ x: 10.5, y: 64, z: 10 - i + 0.5 })), ...Array.from({ length: 10 }, (_, i) => ({ x: 10 - i + 0.5, y: 64, z: 0.5 }))];
  const cut = backTowardFrom(here, trail, [shooter], []);
  assert.ok(cut);
  // The first point more than the slack nearer, on the leg south: (10.5, 4.5), 27.4 from the shooter against the bot's 29.5.
  assert.deepEqual({ x: trail[cut.index].x, z: trail[cut.index].z }, { x: 10.5, z: 4.5 });
  const kept = trail.slice(cut.index + 1).find((p) => across(p, here) >= COVER_BACK_MIN);
  assert.deepEqual(kept && { x: kept.x, z: kept.z }, { x: 10.5, z: 3.5 }, "back as far as the turn, no farther");
});

test("a mob on another floor bars nothing; a known mob beside the bot is not walked past", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const trail = Array.from({ length: 20 }, (_, i) => ({ x: 0.5, y: 64, z: 20 - i + 0.5 }));
  assert.equal(backTowardFrom(here, trail, [], [{ name: "zombie", x: 0.5, y: 72, z: 10.5 }]), null);
  const cut = backTowardFrom(here, trail, [], [{ name: "zombie", x: 0.5, y: 64, z: 4.5 }]);
  assert.ok(cut && cut.mob?.name === "zombie");
  assert.ok(trail[cut.index].z <= 4.5, "cut before the mob is reached");
});

test("coverBar: cells nearer a shooter than the slack and cells toward a known mob are shut, the bot's own cell never", () => {
  const bar = coverBar(HERE, [BLAZE], WITHERS);
  assert.equal(bar(-18, 79, 27), false, "its own cell");
  assert.equal(bar(-19, 79, 31), true, "three south: nearer the blaze");
  assert.equal(bar(-18, 79, 20), false, "north: away");
  assert.equal(bar(-8, 80, 36), true, "by the wither skeleton");
  // A cell east of the bot, level with it: no nearer the blaze, 9 from the nearer wither skeleton.
  assert.equal(bar(-15, 79, 26), false);
});

test("pickAwayCells: the cell farthest gained from every danger soonest, none nearer than the gain, none on a bad floor", () => {
  const here = { x: 0.5, z: 0.5 };
  const dangers = [{ x: 0.5, z: 30 }];
  const cells = [
    { x: 0, y: 64, z: 4, steps: 4 }, // toward
    { x: 8, y: 64, z: 0, steps: 8 }, // across: a gain of about 1
    { x: 0, y: 64, z: -4, steps: 4 }, // away but under 6 across
    { x: 0, y: 64, z: -8, steps: 8 },
    { x: 0, y: 64, z: -14, steps: 14 },
    { x: 0, y: 64, z: -16, steps: 16, hot: true },
    { x: 3, y: 64, z: -14, steps: 40 } // as far, a long way round
  ];
  const picked = pickAwayCells(cells, here, dangers);
  assert.deepEqual(picked.map((c) => `${c.x},${c.z}`), ["0,-14", "0,-8", "3,-14"]);
  assert.ok(gainFrom(here, { x: 8, z: 0 }, dangers) < COVER_AWAY_GAIN);
  // Two dangers on both sides: only the cells that gain from both.
  const both = pickAwayCells(cells, here, [...dangers, { x: 0.5, z: -30 }]);
  assert.deepEqual(both, []);
  // No danger at all (never asked so): every cell far enough across on a good floor counts.
  assert.equal(pickAwayCells(cells, here, []).length, 4);
});

test("wallInBody: cm4gd-03's stand, 0.10 across the border into the wall's cell", () => {
  // The bot at z 27.80 (its box to 28.10); the wall's cell south of the feet's, (-18, 28).
  assert.equal(wallInBody(HERE, { x: -18, z: 28 }), true);
  // In the middle of its cell: the cell beside it is free.
  assert.equal(wallInBody({ x: -17.5, y: 79, z: 27.5 }, { x: -18, z: 28 }), false);
  // 0.2 off the middle (against a block): its box ends at the border.
  assert.equal(wallInBody({ x: -17.5, y: 79, z: 27.7 }, { x: -18, z: 28 }), false);
});
