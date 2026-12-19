// Round 9k: the strip mine's pattern and decisions (stripPlan.ts), in memory. The pattern: its blocks seen a block dug
// against the other patterns a player digs; every face its shafts expose in sight from the stand they are dug from (an
// in-memory world of rock, sight.ts's own test), their last cell in a player's reach. The decisions: what an opened cell
// shows (lava at the feet's height, in the floor, at the ceiling, in a shaft's wall; water; open space; gravel over it)
// and what is done about it, with and without lava looked for; the turns; the levels; the words after a call.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { blockInSight } from "./sight";
import { siteBot, siteWorld } from "./testing/siteWorld";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import {
  BRANCH_DEPTH,
  BRANCH_EVERY,
  CAVE_CELLS,
  COMPASS,
  answerTo,
  compassOf,
  dirOfWords,
  faceNeighbours,
  facingDir,
  keyOf,
  leftOf,
  levelFor,
  nextCells,
  openingOf,
  patternYield,
  rightOf,
  shaftCells,
  shaftsFor,
  shaftsHere,
  spaceKind,
  stripNext,
  turnWays,
  type Neighbour
} from "./stripPlan";
import { stripOptions } from "./stripMine";

test("the pattern (strip1, the owner's word): shafts one high at the eyes' height, every 4 (3 rock between), 4 deep: fewer digs a cell of the way for about as much seen a dig", () => {
  const chosen = patternYield(BRANCH_EVERY, BRANCH_DEPTH, [1], 40);
  assert.equal(BRANCH_EVERY, 4);
  assert.equal(BRANCH_DEPTH, 4);
  // 16 dug a period of 4 cells: 4.0 a cell of the way.
  assert.equal(chosen.dug, 16 * 40);
  assert.ok(chosen.perDug >= 3.1, `chosen ${chosen.perDug}`);
  // One column of the head's row between the shafts unseen.
  assert.ok(chosen.headRowSeen > 0.75 && chosen.headRowSeen < 0.9, `head's row ${chosen.headRowSeen}`);
  // 9k's every third: the head's row whole, about as much seen a dig, 4.67 digs a cell of the way.
  const every3 = patternYield(3, 4, [1], 40);
  assert.equal(every3.headRowSeen, 1);
  assert.ok(Math.abs(every3.perDug - chosen.perDug) < 0.05, `every 3 ${every3.perDug}, every 4 ${chosen.perDug}`);
  assert.ok(chosen.dug / (BRANCH_EVERY * 40) < (every3.dug / (3 * 40)) * 0.9, "at least a tenth fewer digs a cell of the way");
  // Two high (the classic branch mine), every second cell, a tunnel alone.
  const twoHigh = patternYield(4, 4, [0, 1], 40);
  const every2 = patternYield(2, 4, [1], 40);
  const tunnel = patternYield(4, 0, [1], 40);
  assert.ok(chosen.perDug > twoHigh.perDug + 0.4, `two high ${twoHigh.perDug}`);
  assert.ok(chosen.perDug > every2.perDug + 0.4, `every 2 ${every2.perDug}`);
  assert.ok(tunnel.perDug < chosen.perDug && tunnel.headRowSeen === 0, `tunnel alone ${JSON.stringify(tunnel)}`);
});

test("strip1: no shafts with lava the only thing looked for (the knob on); any ore wanted, or the knob off: shafts", () => {
  assert.equal(shaftsFor({ lava: true }), false);
  assert.equal(shaftsFor({ lava: true, iron: 0 }), false);
  assert.equal(shaftsFor({ lava: true, iron: 8 }), true);
  assert.equal(shaftsFor({ lava: true, diamond: 1 }), true);
  assert.equal(shaftsFor({ iron: 20 }), true);
  assert.equal(shaftsFor({ coal: 4 }), true);
  assert.equal(shaftsFor({ lava: true }, false), true);
});

test("the cells: the step's head cell before its feet cell; the shafts left and right of the way at the head's row", () => {
  const stand = { x: 10, y: 16, z: 20 };
  assert.deepEqual(nextCells(stand, COMPASS.east), [{ x: 11, y: 17, z: 20 }, { x: 11, y: 16, z: 20 }]);
  assert.deepEqual(shaftCells(stand, COMPASS.north, "left"), [1, 2, 3, 4].map((k) => ({ x: 10 - k, y: 17, z: 20 })));
  assert.deepEqual(shaftCells(stand, COMPASS.north, "right"), [1, 2, 3, 4].map((k) => ({ x: 10 + k, y: 17, z: 20 })));
  assert.deepEqual(shaftCells(stand, COMPASS.east, "left")[3], { x: 10, y: 17, z: 16 });
  assert.deepEqual(leftOf(COMPASS.north), COMPASS.west);
  assert.deepEqual(rightOf(COMPASS.north), COMPASS.east);
  assert.deepEqual(leftOf(COMPASS.east), COMPASS.north);
  assert.equal(compassOf(COMPASS.south), "south");
  assert.ok(shaftsHere(4) && !shaftsHere(3));
  // The yaw (mineflayer: 0 north, pi/2 west) and a sound's way.
  assert.deepEqual(facingDir(0), COMPASS.north);
  assert.deepEqual(facingDir(Math.PI / 2), COMPASS.west);
  assert.deepEqual(facingDir(Math.PI), COMPASS.south);
  assert.deepEqual(facingDir(-Math.PI / 2), COMPASS.east);
  assert.deepEqual(dirOfWords("east"), COMPASS.east);
  assert.deepEqual(dirOfWords("north-west"), COMPASS.west);
  assert.equal(dirOfWords("here"), null);
});

test("the shafts in sight and reach: from anywhere in the stand's cell the eyes see every face the shafts expose, the last cell within 4.5", () => {
  // Rock, with the tunnel (x 0 to 12 at z 0, feet y 64) and the shafts every BRANCH_EVERY (x 0, 4, 8, 12) dug.
  const dug = new Set<string>();
  for (let x = 0; x <= 12; x++) for (const y of [64, 65]) dug.add(keyOf({ x, y, z: 0 }));
  for (let x = 0; x <= 12; x += BRANCH_EVERY) for (const side of ["left", "right"] as const) for (const c of shaftCells({ x, y: 64, z: 0 }, COMPASS.east, side)) dug.add(keyOf(c));
  const fixture = { name: "9k-pattern", dim: "overworld", from: "built", kept: { x0: -8, x1: 24, y0: 56, y1: 72, z0: -12, z1: 12 }, palette: [], rows: [] } as SiteFixture;
  const world = siteWorld(fixture, (x, y, z) => (dug.has(`${x},${y},${z}`) ? "minecraft:air" : "minecraft:stone"));
  for (const stand of [{ x: BRANCH_EVERY, y: 64, z: 0 }, { x: 2 * BRANCH_EVERY, y: 64, z: 0 }]) {
    for (const [ox, oz] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.8], [0.2, 0.8], [0.8, 0.2]]) {
      const bot = siteBot(world, new Vec3(stand.x + ox, stand.y, stand.z + oz));
      const eye = new Vec3(stand.x + ox, stand.y + 1.62, stand.z + oz);
      const missed: string[] = [];
      for (const side of ["left", "right"] as const) {
        for (const c of shaftCells(stand, COMPASS.east, side)) {
          for (const n of faceNeighbours(c)) {
            if (dug.has(keyOf(n))) continue;
            if (!blockInSight(bot, n, eye)) missed.push(keyOf(n));
          }
        }
        // Reach: the nearest point of the last cell within 4.5 of the eyes.
        const last = shaftCells(stand, COMPASS.east, side)[BRANCH_DEPTH - 1];
        const nearest = (v: number, lo: number): number => Math.max(lo, Math.min(lo + 1, v));
        const d = Math.hypot(eye.x - nearest(eye.x, last.x), eye.y - nearest(eye.y, last.y), eye.z - nearest(eye.z, last.z));
        assert.ok(d <= 4.5, `the last cell ${keyOf(last)} ${d.toFixed(2)} from the eyes at ${ox},${oz}`);
      }
      assert.deepEqual(missed, [], `from ${stand.x + ox}, ${stand.z + oz}`);
      // The main tunnel's walls, floor and ceiling a step ahead too.
      for (const c of nextCells(stand, COMPASS.east)) for (const n of faceNeighbours(c)) if (!dug.has(keyOf(n))) assert.ok(blockInSight(bot, n, eye), `${keyOf(n)} beside the next cell`);
    }
  }
});

const at = (x: number, y: number, z: number) => ({ x, y, z });
const around = (cell: { x: number; y: number; z: number }, names: Record<string, string>): Neighbour[] => faceNeighbours(cell).map((n) => ({ at: n, name: names[keyOf(n)] ?? "stone" }));
const none = (): boolean => false;

test("what an opened cell shows, and what is done: lava at the feet's height, in the floor, at the ceiling, in a shaft's wall; water; open space; gravel", () => {
  // The tunnel east at y 16; the bot at (10, 16, 0); the next cells (11, 17, 0) and (11, 16, 0).
  const feet = at(11, 16, 0);
  const head = at(11, 17, 0);
  const ours = (p: { x: number; y: number; z: number }): boolean => p.x === 10 && p.z === 0 && (p.y === 16 || p.y === 17);
  // Lava at the feet's height ahead (behind the dug block): it runs in, sealed; with lava looked for, the climb.
  const ahead = openingOf(feet, around(feet, { "12,16,0": "lava" }), ours);
  assert.deepEqual(ahead.lava, [at(12, 16, 0)]);
  assert.equal(ahead.lavaOnlyBelow, false);
  assert.equal(answerTo(ahead, "feet", false).act, "seal");
  assert.equal(answerTo(ahead, "feet", true).act, "climb");
  // Lava beside the next cell (in the tunnel's wall).
  assert.equal(answerTo(openingOf(feet, around(feet, { "11,16,1": "lava" }), ours), "feet", false).act, "seal");
  // In the floor ahead: it does not run in; the way there ends; with lava looked for, the lake one under the feet.
  const floor = openingOf(feet, around(feet, { "11,15,0": "lava" }), ours);
  assert.equal(floor.lavaOnlyBelow, true);
  assert.equal(answerTo(floor, "feet", false).act, "seal");
  assert.equal(answerTo(floor, "feet", true).act, "lake");
  assert.equal(answerTo(floor, "doorFeet", true).act, "lake");
  // At the ceiling (over the head cell): it falls in; sealed, or the climb.
  const ceiling = openingOf(head, around(head, { "11,18,0": "lava" }), ours);
  assert.equal(answerTo(ceiling, "head", false).act, "seal");
  assert.equal(answerTo(ceiling, "head", true).act, "climb");
  // Under a head cell (lava in the next feet cell): never a lake.
  assert.equal(answerTo(openingOf(head, around(head, { "11,16,0": "lava" }), ours), "head", true).act, "climb");
  // In a shaft's wall, and under a shaft's cell (its top at the feet's height: one up for the cast).
  const shaft = at(10, 17, -3);
  assert.equal(answerTo(openingOf(shaft, around(shaft, { "11,17,-3": "lava" }), none), "shaft", false).act, "seal");
  assert.equal(answerTo(openingOf(shaft, around(shaft, { "10,16,-3": "lava" }), none), "shaft", false).act, "seal");
  assert.equal(answerTo(openingOf(shaft, around(shaft, { "10,16,-3": "lava" }), none), "shaft", true).act, "climb");
  // Water: sealed, looked for or not.
  assert.equal(answerTo(openingOf(feet, around(feet, { "12,16,0": "water" }), ours), "feet", true).act, "seal");
  // Open space the call did not dig: looked at; its own cells are nothing.
  const space = openingOf(feet, around(feet, { "12,16,0": "air", "11,15,0": "cave_air" }), ours);
  assert.equal(space.open.length, 2);
  assert.equal(space.openBelow, true);
  assert.equal(answerTo(space, "feet", false).act, "space");
  const own = openingOf(feet, around(feet, { "10,16,0": "air", "11,17,0": "air" }), (p) => ours(p) || (p.x === 11 && p.y === 17));
  assert.equal(answerTo(own, "feet", false).act, "go");
  // Lava before water before open space.
  assert.equal(answerTo(openingOf(feet, around(feet, { "12,16,0": "water", "11,16,1": "lava", "11,16,-1": "air" }), ours), "feet", false).act, "seal");
  // Gravel over it falls in: the dig's own loop, nothing to answer.
  const gravel = openingOf(head, around(head, { "11,18,0": "gravel" }), ours);
  assert.equal(gravel.fallsIn, true);
  assert.equal(answerTo(gravel, "head", false).act, "go");
});

test("open space by its size: a cave from 40 cells, a hole under the way, a pocket beside it", () => {
  assert.equal(spaceKind(CAVE_CELLS, false, "feet"), "cave");
  assert.equal(spaceKind(CAVE_CELLS - 1, true, "feet"), "hole");
  assert.equal(spaceKind(5, true, "head"), "pocket");
  assert.equal(spaceKind(5, false, "feet"), "pocket");
  assert.equal(spaceKind(3, true, "shaft"), "pocket");
});

test("the turn: left or right of the blocked way, never toward lava seen, toward lava heard first, away from its own tunnel, alternating", () => {
  const from = at(10, 16, 0);
  const noLava = (): boolean => false;
  const noOurs = (): number => 0;
  // East blocked: north (left) and south (right); left first on an even turn, right on an odd one.
  assert.deepEqual(turnWays(COMPASS.east, from, [], noLava, noOurs, 0), [COMPASS.north, COMPASS.south]);
  assert.deepEqual(turnWays(COMPASS.east, from, [], noLava, noOurs, 1), [COMPASS.south, COMPASS.north]);
  // One tried already from this spot.
  assert.deepEqual(turnWays(COMPASS.east, from, [COMPASS.north], noLava, noOurs, 0), [COMPASS.south]);
  // Lava seen beside the way's first cells: not that way.
  const lavaNorth = (p: { x: number; y: number; z: number }): boolean => p.x === 11 && p.z === -2 && p.y === 16;
  assert.deepEqual(turnWays(COMPASS.east, from, [], lavaNorth, noOurs, 0), [COMPASS.south]);
  // Lava heard to the south: that way first.
  assert.deepEqual(turnWays(COMPASS.east, from, [], noLava, noOurs, 0, COMPASS.south), [COMPASS.south, COMPASS.north]);
  // Its own tunnel to the north: south first.
  assert.deepEqual(turnWays(COMPASS.east, from, [], noLava, (w) => (w.z < 0 ? 6 : 0), 0), [COMPASS.south, COMPASS.north]);
});

test("the level by what is short (the packs' numbers), and the words after a call", () => {
  assert.equal(levelFor(["iron"]), 16);
  assert.equal(levelFor(["diamond", "iron"]), -53);
  assert.equal(levelFor(["lava", "iron"]), -54);
  assert.equal(levelFor(["gold"]), -16);
  assert.equal(levelFor([]), 16);
  const wayBack = { to: { x: 5, y: 70, z: 5 }, blocks: 80 };
  assert.match(stripNext({ stoppedBecause: "found: lava for the cast at (1, -55, 2)", short: [], lava: { at: at(1, -55, 2), stand: at(1, -54, 1) }, lavaWanted: true, wayBack, level: -54 }), /^lava for the cast is in sight from here.*mc\.castPortal\(\) right here/);
  assert.match(stripNext({ stoppedBecause: "found: all of it is carried", short: [], lavaWanted: false, wayBack, level: 16 }), /^all of it is carried/);
  assert.match(stripNext({ stoppedBecause: "time", short: ["iron 3 of 20"], lavaWanted: false, wayBack, level: 16 }), /^call mc\.stripMine again to mine on .*iron 3 of 20/);
  assert.match(stripNext({ stoppedBecause: "a cave opened at (1, 2, 3) (40+ open cells beyond the opening)", short: ["iron 3 of 20"], lavaWanted: false, wayBack, level: 16 }), /mc\.exploreCave\(\{ want \}\)/);
  assert.match(stripNext({ stoppedBecause: "a dead end: bedrock, and no way on", short: ["iron 3 of 20"], lavaWanted: false, wayBack, level: 16 }), /mc\.digDown\(12\)/);
  assert.match(stripNext({ stoppedBecause: "the pickaxes are worn: 30 uses left", short: ["iron 3 of 20"], lavaWanted: false, wayBack, level: 16 }), /^make a pickaxe/);
});

test("the options: checked, with what is wrong said", () => {
  assert.deepEqual(stripOptions({}).want, { iron: 20 });
  assert.equal(stripOptions({ want: { lava: true } }).y, null);
  assert.equal(stripOptions({ maxSeconds: 9999 }).maxSeconds, 570);
  assert.deepEqual(stripOptions({ direction: "west" }).direction, COMPASS.west);
  assert.throws(() => stripOptions({ want: { emerald: 3 } } as never), /want knows iron, gold, coal, diamond and lava/);
  assert.throws(() => stripOptions({ y: -60 }), /y must be a whole number from -58 to 120/);
  assert.throws(() => stripOptions({ direction: "up" } as never), /direction must be north, south, east or west/);
  assert.throws(() => stripOptions({ wants: { iron: 2 } } as never), /knows want, y, maxSeconds, direction, cast, fresh, not wants/);
});
