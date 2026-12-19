// Round 18d (docs/phases/18d.md), the owner's word (2026-12-03, on 17a2's open point 4, translated): "a skeleton there is no
// way to, he should give up on: not just stand there and let himself be shot". The pure halves: the chase's stand with no way
// on (combat.ts noWayStep, the defend's give-up), and 8v's cycle's reach read for one its kill phase lost standing with no
// drop on the straight way (shooterFight.ts reachOf's noWay, the OutOfReach mark's), offline with mineflayer-pathfinder's own
// A* over the kill phase's moves on built places like the server test's (skeletonNoWay18d.itest.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { CLOSE_OUT_OF_REACH_MS, NO_WAY_MOVED, atFollowGoal, noWayStep, reaimWanted } from "./combat";
import { keepOffLavaAndFire } from "./nav";
import { NO_WAY_MS, OutOfReach, noWayKnobs, reachOf } from "./shooterFight";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */
type Planned = { status: string; cost: number; path: Vec3[] };

test("18d: the knobs on, the give-up after the pillager's 3 s", () => {
  assert.deepEqual(noWayKnobs, { defend: true, cycle: true });
  assert.equal(NO_WAY_MS, CLOSE_OUT_OF_REACH_MS);
});

test("18d: the chase's stand with no way on: out of reach short of the follow's goal, kept while the feet stay within 2", () => {
  const out = { inReach: false, atGoal: false, inWater: false };
  const at = (x: number, z: number, now: number) => ({ ...out, feet: { x, y: 64, z }, now });
  const first = noWayStep(null, at(0.5, 4.5, 1000));
  assert.deepEqual(first, { at: { x: 0.5, y: 64, z: 4.5 }, since: 1000 }, "the best node reached: on a pillar, across a gap, behind lava");
  // An arrow's knock (about a block) and the walk back: the same stand.
  assert.equal(noWayStep(first, at(0.5, 3.4, 2000)), first);
  assert.equal(noWayStep(first, at(0.8, 4.4, 3000)), first);
  // Two and more away: a stand begun afresh (a walk on).
  assert.deepEqual(noWayStep(first, at(0.5, 2.4, 3100)), { at: { x: 0.5, y: 64, z: 2.4 }, since: 3100 });
  assert.equal(noWayStep(first, { ...at(0.5, 4.5, 2000), inReach: true }), null, "in reach: the sword");
  assert.equal(noWayStep(first, { ...at(0.5, 4.5, 2000), atGoal: true }), null, "at the goal reached: 17a2's stale aim (the re-aim's)");
  assert.equal(noWayStep(first, { ...at(0.5, 4.5, 2000), inWater: true }), null, "the swim's chase");
  assert.equal(NO_WAY_MOVED, 2);
  // The re-aim is for the goal reached, the stand for the goal not reached: never both.
  for (const atGoal of [true, false]) {
    const reaim = reaimWanted({ inReach: false, moving: false, atGoal, inWater: false, awayBy: 0, sinceLastMs: 1000 });
    assert.notEqual(reaim, noWayStep(null, { ...at(0.5, 4.5, 1000), atGoal }) !== null, `atGoal ${atGoal}`);
  }
});

test("18d: GoalFollow's goal on the pillar's top is not reached from the base's foot (the bot's best node): no way on", () => {
  // The server test's pillar: the skeleton on a column (x 0, z 6) 5 up; the base's foot at (0, 0, 4).
  const target = { position: new Vec3(0.5, 5, 6.5) } as unknown as Entity;
  const goal = new goals.GoalFollow(target, 2);
  goal.hasChanged();
  assert.equal(atFollowGoal(goal, new Vec3(0, 0, 4)), false);
  // The eyes 3.38 under its feet, 1.7 across its box: out of the sword's 3.
  const eyes = new Vec3(0.5, 1.62, 4.5);
  const nearest = new Vec3(0.5, 5, 6.2);
  assert.ok(eyes.distanceTo(nearest) > 3, `${eyes.distanceTo(nearest).toFixed(2)} off`);
});

// ---- the cycle's reach read, offline --------------------------------------------------------------------------------

const BOX = { x0: -20, x1: 20, y0: 40, y1: 72, z0: -12, z1: 24 };
const PALETTE = ["minecraft:air", "minecraft:stone", "minecraft:bedrock", "minecraft:lava"];
/** Stone to y 63 (the feet at 64), cells set by a rule. */
function builtPlace(cells: (x: number, y: number, z: number) => string | null): SiteWorld {
  const rows: SiteFixture["rows"] = [];
  for (let y = BOX.y0; y <= BOX.y1; y++) {
    for (let z = BOX.z0; z <= BOX.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      for (let x = BOX.x0; x <= BOX.x1; x++) {
        const set = cells(x, y, z);
        const i = set === null ? (y <= 63 ? 1 : 0) : PALETTE.indexOf(`minecraft:${set}`);
        const last = runs[runs.length - 1];
        if (last && last[2] === i) last[1]++;
        else runs.push([x - BOX.x0, 1, i]);
      }
      rows.push([y, z, runs]);
    }
  }
  return siteWorld({ name: "built", dim: "overworld", kept: BOX, from: "built", palette: PALETTE, rows } as SiteFixture, (_x, y) => (y <= 63 ? "minecraft:stone" : "minecraft:air"));
}

/** A bot over `world` with what the pathfinder's Movements and A* read, and its getPathFromTo as the plugin's (its A* in slices). */
function plannerBot(world: SiteWorld, at: Vec3): Bot {
  const bot = {
    registry: mcData,
    version: "1.21.11",
    health: 20,
    entity: { id: 1, position: at.clone(), effects: {}, onGround: true, height: 1.8, width: 0.6 },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    world,
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: {
      bestHarvestTool: () => null,
      isMoving: () => false,
      *getPathFromTo(movements: Movements, start: Vec3, goal: goals.Goal, options: { timeout: number }): Generator<{ result: Planned }> {
        const p = start.floored();
        const astar = new AStar(new Move(p.x, p.y, p.z, 0, 0), movements, goal, options.timeout, 40);
        let result = astar.compute();
        yield { result };
        while (result.status === "partial") {
          result = astar.compute();
          yield { result };
        }
      }
    }
  };
  return bot as unknown as Bot;
}

function usualMoves(bot: Bot): Movements {
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  keepOffLavaAndFire(bot, m);
  return m;
}

const skeleton = (at: Vec3, id = 99): Entity => ({ id, name: "skeleton", position: at, height: 1.99, width: 0.6, isValid: true }) as unknown as Entity;

/** The server test's pillar, at the feet's level 64: a base 3 by 3 and 2 high (x -1..1, z 5..7), a column on it to 68 (x 0, z 6). */
const pillar = (): SiteWorld => builtPlace((x, y, z) => (Math.abs(x) <= 1 && z >= 5 && z <= 7 && y >= 64 && y <= 65 ? "bedrock" : x === 0 && z === 6 && y >= 66 && y <= 68 ? "bedrock" : null));
const ON_TOP = new Vec3(0.5, 69, 6.5);
const FOOT = new Vec3(0.5, 64, 4.5);

test("18d: the skeleton on the pillar: a wall on the straight way, no drop: the line's read is in reach (no plan asked); asked whatever the drop, no way", async () => {
  const bot = plannerBot(pillar(), FOOT);
  const usual = usualMoves(bot);
  assert.deepEqual(await reachOf(bot, skeleton(ON_TOP), usual), { across: null, why: null }, "the line: the cycle's, its kill phase stood");
  const read = await reachOf(bot, skeleton(ON_TOP), usual, true);
  assert.equal(read.across, null);
  assert.match(read.why ?? "", /^no way to it (on foot or by a jump|found in)/, `${read.why}`);
});

test("18d: behind a strip of lava 3 wide at the floor's level: no drop on the straight way; asked whatever the drop, no way", async () => {
  const world = builtPlace((_x, y, z) => (y === 63 && z >= 1 && z <= 3 ? "lava" : null));
  const bot = plannerBot(world, new Vec3(0.5, 64, -0.5));
  const usual = usualMoves(bot);
  const at = new Vec3(0.5, 64, 6.5);
  assert.deepEqual(await reachOf(bot, skeleton(at), usual), { across: null, why: null }, "the line: no drop read over lava at the floor's level");
  const read = await reachOf(bot, skeleton(at), usual, true);
  assert.notEqual(read.why, null, "no way across the lava on foot or by a jump");
});

test("18d: a skeleton the bot can walk to is in reach whatever the drop (a way found ends the mark)", async () => {
  // The base alone (2 high), the skeleton on the open floor beside it.
  const world = builtPlace((x, y, z) => (Math.abs(x) <= 1 && z >= 5 && z <= 7 && y >= 64 && y <= 65 ? "bedrock" : null));
  const bot = plannerBot(world, FOOT);
  const read = await reachOf(bot, skeleton(new Vec3(4.5, 64, 9.5)), usualMoves(bot), true);
  assert.equal(read.why, null);
});

test("18d: a no-way mark holds after the bot moved, asked again of the pathfinder; the line's mark (no drop) is gone at the re-ask", async () => {
  for (const noWay of [true, false]) {
    const bot = plannerBot(pillar(), FOOT);
    (bot.pathfinder as unknown as { movements: Movements }).movements = usualMoves(bot);
    const s = skeleton(ON_TOP);
    (bot.entities as Record<number, Entity>)[99] = s;
    const book = new OutOfReach(bot);
    book.note(s, "no way to it on foot or by a jump (the kill phase stood 2.5 s with no way on)", noWay);
    assert.ok(book.holds(99), "marked");
    // The bot gone 3 back (take_cover's way): asked again in the background.
    bot.entity.position = new Vec3(0.5, 64, 1.5);
    book.holds(99);
    for (let i = 0; i < 100 && (noWay ? false : book.holds(99)); i++) await new Promise((r) => setTimeout(r, 20));
    if (noWay) {
      await new Promise((r) => setTimeout(r, 1500));
      assert.ok(book.holds(99), "18d: still no way from there: the mark holds");
    } else assert.equal(book.holds(99), null, "the line's re-ask: no drop on the straight way, in reach by the read");
  }
});
