// Round 22e (fleeAway.ts, z22f, the owner's word of 2026-12-07: never toward the danger in a flight): the pure rule, and the picks
// of z22f's flight replayed on its corridor (the fixture 22e-z22f-corridor, read offline from a copy of the run's world).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { deadEndAheadReader } from "./deadEnd";
import { AWAY_INSIDE_REACH, AWAY_KEEP, AWAY_SLACK, awayBar, awayCounts, fleeAwayKnobs, insideThem, towardWhich, wayAheadToward } from "./fleeAway";
import { FLIGHT_POCKET, pickRefuge, reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";

/** z22f at its second leg: the bot at x -167.1 in the corridor, the wither skeleton it fled from one block west, at its heels. */
const BOT = { x: -167.1, y: 64, z: 108.5 };
const WITHER = { name: "wither_skeleton", x: -168, y: 64, z: 108.5 };
/** The skeleton whose arrow came at -2.2 s, 19 west: out of the flight's group (past 14, its 16 of sight). */
const SKELETON = { name: "skeleton", x: -186.5, y: 64, z: 108.7 };

test("22e: the knob is on by default", () => {
  assert.equal(fleeAwayKnobs.on, true);
});

test("22e: towardWhich bars the way back past one at hand, the way on is free", () => {
  // West along the corridor, on its far side of the three-wide corridor too (past it at two off).
  assert.equal(towardWhich(BOT, { x: -170, y: 64, z: 108 }, [WITHER])?.name, "wither_skeleton");
  assert.equal(towardWhich(BOT, { x: -170, y: 64, z: 106 }, [WITHER])?.name, "wither_skeleton");
  assert.equal(towardWhich(BOT, { x: -169, y: 64, z: 106 }, [WITHER])?.name, "wither_skeleton");
  // East, and level with the bot beside it: away.
  assert.equal(towardWhich(BOT, { x: -160, y: 64, z: 108 }, [WITHER]), null);
  assert.equal(towardWhich(BOT, { x: -166, y: 64, z: 106 }, [WITHER]), null);
});

test("22e: towardWhich keeps AWAY_KEEP from one farther off, and no nearer than now to one nearer", () => {
  // The skeleton 19.4 west: a way may come to 7.5 of it, no nearer.
  assert.equal(towardWhich(BOT, { x: -180, y: 64, z: 108 }, [SKELETON])?.name, "skeleton");
  assert.equal(towardWhich(BOT, { x: -178, y: 64, z: 108 }, [SKELETON]), null);
  assert.equal(AWAY_KEEP - AWAY_SLACK, 7.5);
  // One 5 north in open ground: a cell 3.6 from it (nearer than 5 less the slack) is toward it; one 7.1 off and sideways is not.
  const zombie = { name: "zombie", x: 0.5, y: 64, z: -4.5 };
  const from = { x: 0.5, y: 64, z: 0.5 };
  assert.equal(towardWhich(from, { x: 3, y: 64, z: -3 }, [zombie])?.name, "zombie");
  assert.equal(towardWhich(from, { x: 5, y: 64, z: 0 }, [zombie]), null);
  // Past it along the line from the bot (4 or more of its 5): toward, however far sideways.
  assert.equal(towardWhich(from, { x: 9, y: 64, z: -5 }, [zombie])?.name, "zombie");
});

test("22e: towardWhich: another floor bars nothing", () => {
  const below = { name: "wither_skeleton", x: -168, y: 58, z: 108.5 };
  assert.equal(towardWhich(BOT, { x: -170, y: 64, z: 108 }, [below]), null);
  assert.equal(towardWhich(BOT, { x: -170, y: 61, z: 108 }, [below])?.name, "wither_skeleton");
});

test("22e: awayBar never bars the bot's own cell", () => {
  const atFeet = { name: "zombie", x: -167.3, y: 64, z: 108.5 };
  const bar = awayBar(BOT, [atFeet]);
  assert.equal(bar(-168, 64, 108), false);
  assert.equal(bar(-169, 64, 108), true);
  assert.equal(bar(-166, 64, 108), false);
});

test("22e: awayCounts leaves out the neutral kinds, the ghast, the dragon and a small cube", () => {
  for (const name of ["enderman", "piglin", "zombified_piglin", "ghast", "ender_dragon"]) assert.equal(awayCounts(name), false, name);
  assert.equal(awayCounts("slime", 1), false);
  assert.equal(awayCounts("magma_cube", 1), false);
  assert.equal(awayCounts("magma_cube", 2), true);
  for (const name of ["zombie", "wither_skeleton", "skeleton", "blaze", "piglin_brute", "hoglin", "creeper"]) assert.equal(awayCounts(name), true, name);
});

test("22e: wayAheadToward reads the nodes after the nearest one", () => {
  const east = Array.from({ length: 12 }, (_, i) => ({ x: -168 + i, y: 64, z: 108 }));
  assert.equal(wayAheadToward(BOT, east, [WITHER]), null);
  // The path back west through the wither skeleton.
  const west = Array.from({ length: 12 }, (_, i) => ({ x: -167 - i, y: 64, z: 108 }));
  assert.equal(wayAheadToward(BOT, west, [WITHER])?.name, "wither_skeleton");
  // A path east whose first nodes lay behind the bot (already walked): those are not read.
  const walked = [{ x: -172, y: 64, z: 108 }, { x: -170, y: 64, z: 108 }, ...east];
  assert.equal(wayAheadToward(BOT, walked, [WITHER]), null);
  // One come into the way ahead, 6 east.
  assert.equal(wayAheadToward(BOT, east, [{ name: "zombie", x: -160.5, y: 64, z: 108.5 }])?.name, "zombie");
  assert.equal(wayAheadToward(BOT, [], [WITHER]), null);
});

test("22e: z22f's second leg on its corridor: the line's pick went back west past the wither skeleton, the away rule's stays east", () => {
  const look = siteLookup(readSite("22e-z22f-corridor"));
  const lookup = (x: number, y: number, z: number) => look(new Vec3(x, y, z));
  const feet = { x: Math.floor(BOT.x), y: 64, z: Math.floor(BOT.z) };
  const start = { x: -179.2, z: 108.3 };
  const group = [{ position: WITHER }];
  // The line: 14j's dead end ahead passes the east over (the corridor's end over the open air, the junction's arms broken off).
  const all = reachableCells(lookup, feet);
  const lineReader = deadEndAheadReader(lookup, { x: BOT.x, z: BOT.z }, reachableCells, FLIGHT_POCKET);
  const line = pickRefuge(all, { x: BOT.x, z: BOT.z }, group, new Set(), start, undefined, lineReader);
  assert.ok(line && line.x <= -190, `the line's pick ${JSON.stringify(line)}`);
  // The away rule: only the cells reached away from the wither skeleton and the skeleton; the best of them east, in the dead end.
  const bar = awayBar(BOT, [WITHER, SKELETON]);
  const away = reachableCells(lookup, feet, undefined, undefined, { pass: (x, y, z) => !bar(x, y, z) });
  assert.ok(away.every((c) => c.x >= -168), "no cell west of the wither skeleton");
  const reader = deadEndAheadReader(lookup, { x: BOT.x, z: BOT.z }, reachableCells, FLIGHT_POCKET);
  const fix = pickRefuge(away, { x: BOT.x, z: BOT.z }, group, new Set(), start, undefined, reader);
  assert.ok(fix && fix.x >= -160, `the away pick ${JSON.stringify(fix)}`);
  // In a dead end: the flight reads 13u's dead end for it (reflexes.ts fleeGroup), its far end the refuge.
  assert.equal(reader(fix!), true);
});

test("22e: insideThem: at the rule's end, one that strikes at hand (z22e's place), else the rule's end", () => {
  // Three zombies at 0.7 to 1.2 round the bot: inside them.
  assert.equal(insideThem([0.7, 0.9, 1.2]), true);
  assert.equal(insideThem([AWAY_INSIDE_REACH, 6]), true);
  // None that strikes at hand (z13n's wither skeletons 6 and more off; the shooters are not passed): the walls, as before.
  assert.equal(insideThem([3.1, 6, 12]), false);
  assert.equal(insideThem([]), false);
  if (process.env.FLEEAWAY22E_INSIDE === undefined) assert.equal(fleeAwayKnobs.inside, true);
});
