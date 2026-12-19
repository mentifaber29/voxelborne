// Round 9z (docs/phases/9z.md): a skeleton out of reach on foot (z9v-s6). Offline, on the run's own place (the fixture
// 9z-z9v-bridge, read from a copy of server 6's region files after the run): the reach read (shooterFight.ts reachOf)
// with mineflayer-pathfinder's own A* over the kill phase's moves and jumps (chaseMovements), as the cycle asks it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { fightingMovements } from "./combat";
import { keepOffLavaAndFire } from "./nav";
import { ACROSS_DROP, KILL_WALK, chaseMovements, reachOf } from "./shooterFight";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */
type Planned = { status: string; cost: number; path: Array<Vec3 & { parkour?: boolean }> };

/** The run's bridge's end (feet), where the cycle cut the program at 56.93 min, and the skeleton's nook in the far wall. */
const BRIDGE_END = new Vec3(-4577.5, -27, -13387.5);
const NOOK = new Vec3(-4579.5, -27, -13380.5);
/** The blocks the run placed after the cut (its flight's walls, a placeNearby's): out, as at the cut. */
const LATER = [new Vec3(-4578, -27, -13389), new Vec3(-4578, -26, -13389), new Vec3(-4578, -27, -13388)];
/** bridge1: the bridge three longer, a gap of 1 (z -13384) before the far rim. */
const LONGER = [-13387, -13386, -13385].map((z) => new Vec3(-4578, -28, z));
const BRIDGE1_END = new Vec3(-4577.5, -27, -13384.5);

const BLOCK = (name: string): number => (require("prismarine-block")(mcData).fromString(`minecraft:${name}`, 0) as { stateId: number }).stateId; // eslint-disable-line @typescript-eslint/no-require-imports

function runPlace(longer: boolean): SiteWorld {
  const world = siteWorld(readSite("9z-z9v-bridge"), () => "minecraft:deepslate");
  for (const p of LATER) world.setBlockStateId(p, BLOCK("air"));
  if (longer) for (const p of LONGER) world.setBlockStateId(p, BLOCK("cobblestone"));
  return world;
}

/** A bot over `world` with what the pathfinder's Movements and A* read, and its getPathFromTo as the plugin's (its A* in slices). */
function plannerBot(world: SiteWorld, at: Vec3, health = 20): Bot {
  const bot = {
    registry: mcData,
    version: "1.21.11",
    health,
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

/** The usual moves as setupNavigation sets them in the overworld (digging, towers, parkour, drops of 4), with keepOffLavaAndFire's. */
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

const skeleton = (at: Vec3): Entity => ({ id: 99, name: "skeleton", position: at, height: 1.99, width: 0.6, isValid: true }) as unknown as Entity;

function planWith(movements: Movements, from: Vec3, target: Vec3): Planned {
  const p = from.floored();
  return new AStar(new Move(p.x, p.y, p.z, 0, 0), movements, new goals.GoalFollow(skeleton(target), 1.5), 3000, 3000).compute();
}

test("9z, z9v-s6's place: at the end of its bridge the skeleton in the nook 7 off is across a drop of 16, and the kill phase's moves with the jumps find no way: out of reach", async () => {
  const world = runPlace(false);
  const bot = plannerBot(world, BRIDGE_END);
  const usual = usualMoves(bot);
  const read = await reachOf(bot, skeleton(NOOK), usual);
  assert.ok(read.across !== null && read.across >= 16, `across a drop of ${read.across}`);
  assert.match(read.why ?? "", /no way to it on foot or by a jump/, "the pathfinder's no way (the bridge's nine cells and the nook on the pillar)");
  // The line's kill phase (the fight's moves, no jumps) found none either: the stand of the run.
  assert.notEqual(planWith(fightingMovements(usual), BRIDGE_END, NOOK).status, "success");
});

test("9z, the owner's word (a gap one wide is jumped): the bridge three longer, a gap of 1 before the rim: a way with a jump at health 20; 10c: the fight's own moves take it too", async () => {
  const world = runPlace(true);
  const bot = plannerBot(world, BRIDGE1_END);
  const usual = usualMoves(bot);
  const read = await reachOf(bot, skeleton(NOOK), usual);
  assert.ok(read.across !== null && read.across >= ACROSS_DROP, `across a drop of ${read.across}`);
  assert.equal(read.why, null, "in reach by a jump");
  const r = planWith(chaseMovements(bot, usual), BRIDGE1_END, NOOK);
  assert.equal(r.status, "success");
  assert.ok(r.path.some((n) => n.parkour === true), `a jump in the way: ${r.path.map((n) => `${n.x},${n.y},${n.z}${n.parkour ? "j" : ""}`).join(" ")}`);
  // 10c: the fight's own moves take the simple jump too (the line's took none: no parkour in a fight).
  const fight = planWith(fightingMovements(usual), BRIDGE1_END, NOOK);
  assert.equal(fight.status, "success", "10c: the fight's moves take the simple jump");
  assert.ok(fight.path.some((n) => n.parkour === true));
});

test("10c (was 9z's margin): the simple jump over the gap 16 deep at any health: at 15 (where 9z kept 7b's margin and went back) and at 6 it is in reach by the jump", async () => {
  const world = runPlace(true);
  for (const health of [15, 6]) {
    const low = plannerBot(world, BRIDGE1_END, health);
    const read = await reachOf(low, skeleton(NOOK), usualMoves(low));
    assert.equal(read.why, null, `in reach by the jump at ${health}`);
  }
});

// A built place: stone to y 63 (the feet at 64), cells set by a rule.
const BOX = { x0: -20, x1: 20, y0: 40, y1: 72, z0: -12, z1: 24 };
function builtPlace(cells: (x: number, y: number, z: number) => string | null): SiteWorld {
  const palette = ["minecraft:air", "minecraft:stone"];
  const rows: SiteFixture["rows"] = [];
  for (let y = BOX.y0; y <= BOX.y1; y++) {
    for (let z = BOX.z0; z <= BOX.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      for (let x = BOX.x0; x <= BOX.x1; x++) {
        const set = cells(x, y, z);
        const i = set === null ? (y <= 63 ? 1 : 0) : palette.indexOf(`minecraft:${set}`);
        const last = runs[runs.length - 1];
        if (last && last[2] === i) last[1]++;
        else runs.push([x - BOX.x0, 1, i]);
      }
      rows.push([y, z, runs]);
    }
  }
  return siteWorld({ name: "built", dim: "overworld", kept: BOX, from: "built", palette, rows } as SiteFixture, (_x, y) => (y <= 63 ? "minecraft:stone" : "minecraft:air"));
}

test("9z: a skeleton up on a ledge behind a wall is no gap (8v's cycle as it was): no plan asked, in reach by this read", async () => {
  // A ledge 2 up from z 4 on, its face sheer.
  const world = builtPlace((_x, y, z) => (z >= 4 && y >= 64 && y <= 65 ? "stone" : null));
  const bot = plannerBot(world, new Vec3(0.5, 64, 0.5));
  const read = await reachOf(bot, skeleton(new Vec3(0.5, 66, 6.5)), usualMoves(bot));
  assert.deepEqual(read, { across: null, why: null });
});

test("9z: across a trench too wide to jump, a way round within the kill's walk is a way; a longer one is none", async () => {
  // A trench 5 wide (z 2..6) 10 deep, from x -half to half; the skeleton 9 off across it.
  const trench = (half: number): SiteWorld => builtPlace((x, y, z) => (Math.abs(x) <= half && z >= 2 && z <= 6 && y >= 54 && y <= 63 ? "air" : null));
  const from = new Vec3(0.5, 64, 0.5);
  const at = new Vec3(0.5, 64, 9.5);
  const near = plannerBot(trench(5), from);
  const short = await reachOf(near, skeleton(at), usualMoves(near));
  assert.ok(short.across !== null, "across");
  assert.equal(short.why, null, "the way round about 20: in reach");
  const far = plannerBot(trench(15), from);
  const long = await reachOf(far, skeleton(at), usualMoves(far));
  assert.ok(long.why !== null && /longer than the kill's walk/.test(long.why), `the way round about 38: ${long.why}`);
  assert.ok(KILL_WALK >= 30 && KILL_WALK <= 34, `the kill's walk ${KILL_WALK}`);
});

test("9z: a mark holds while the skeleton stays out of reach; in the sword's reach, dead, or a way found from where the bot went, it is gone", async () => {
  const { OutOfReach } = await import("./shooterFight");
  // The trench 5 wide (z 2..6) wall to wall: no way round.
  const world = builtPlace((_x, y, z) => (z >= 2 && z <= 6 && y >= 54 && y <= 63 ? "air" : null));
  const bot = plannerBot(world, new Vec3(0.5, 64, 0.5));
  (bot.pathfinder as unknown as { movements: Movements }).movements = usualMoves(bot);
  const s = skeleton(new Vec3(0.5, 64, 9.5));
  const other = { ...skeleton(new Vec3(3.5, 64, 9.5)), id: 98 } as unknown as Entity;
  (bot.entities as Record<number, Entity>)[99] = s;
  (bot.entities as Record<number, Entity>)[98] = other;
  const book = new OutOfReach(bot);
  book.note(s, "across a drop of 10, no way to it on foot or by a jump");
  assert.ok(book.holds(99), "marked");
  assert.equal(book.all([s]), book.holds(99), "every one in sight out of reach: the nearest's mark");
  assert.equal(book.all([s, other]), null, "one not marked: the cycle's");
  // The bot gone over to the far side (moved more than REPLAN_MOVED): asked again in the background, in reach from
  // there, the mark gone.
  bot.entity.position = new Vec3(4.5, 64, 7.5);
  book.holds(99);
  for (let i = 0; i < 50 && book.holds(99); i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(book.holds(99), null, "in reach from where it went: the mark gone");
  // In the sword's reach: gone at once.
  bot.entity.position = new Vec3(0.5, 64, 0.5);
  book.note(s, "out of reach");
  s.position = new Vec3(0.5, 64, 2.0);
  assert.equal(book.holds(99), null, "in the sword's reach");
  // Dead: gone.
  s.position = new Vec3(0.5, 64, 9.5);
  book.note(s, "out of reach");
  (s as unknown as { health: number }).health = 0;
  assert.equal(book.holds(99), null, "dead");
});
