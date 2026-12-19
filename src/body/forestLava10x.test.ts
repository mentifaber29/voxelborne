// Round 10x (docs/phases/10x.md): z10n-s1's death in a warped forest (157.2 min, "tried to swim in lava"). Offline, on the
// place as the walk met it (fixtures/sites/10x-z10n-before.json.gz: read after the death on server 1, the walk's trench put
// back as the world generated it, the lava falls run in again from over the box) and as the death left it
// (10x-z10n-forestlava.json.gz).
//
// The hunt's walk to "the forest's floor not walked yet at (-1219, 42, -1287)" planned a trench under the floor (feet at
// y 39) past two lava falls' landings at (-1207, 41, -1268) and (-1206, 41, -1270): the plugin's dontCreateFlow sees lava
// over a dug block and beside it only, not beside the open cell over it. Popped with the dig, the sprouts on the floor
// block woke the landing beside them; it ran over into the trench (the server's probe, 10x.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { planWays, type WayOptions } from "./lavaEscape";
import { lavaBesideTheCellOver, lavaOverTheFeetBeside, lavaStreamBeside } from "./lavaFlow";
import { aimPearl, arrivesOnLanding, lookDirection, pearlAimKnobs, pearlFlight, PEARL_FROM_EYES, PEARL_SPEED } from "./lavaPearl";
import { keepOffLavaAndFire, lavaNeverCost, lavaOverDigRule, FORBIDDEN } from "./nav";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */
type Planned = { status: string; path: Array<Vec3 & { toBreak: Vec3[]; toPlace: unknown[] }> };

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);
const outside = (_x: number, y: number): string => (y < 30 ? "minecraft:lava[level=0]" : y > 55 ? "minecraft:air" : "minecraft:netherrack");
let beforeWorld: SiteWorld | null = null;
let afterWorld: SiteWorld | null = null;
const before = (): SiteWorld => (beforeWorld ??= siteWorld(readSite("10x-z10n-before"), outside, 1));
const after = (): SiteWorld => (afterWorld ??= siteWorld(readSite("10x-z10n-forestlava"), outside, 1));
const lookupIn = (world: SiteWorld) => (p: Vec3) => world.getBlock(p);
const key = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;

/** 14v: the line's aim (lavaPearl.ts pearlAimKnobs.spread off), as this round recorded it. */
function lineAim<T>(f: () => T): T {
  const was = pearlAimKnobs.spread;
  pearlAimKnobs.spread = false;
  try {
    return f();
  } finally {
    pearlAimKnobs.spread = was;
  }
}

/** The 7 blocks the run's world lost before the escape (the walk's digs: the old worlds' region files and the netherrack picked up). */
const TRENCH = [V(-1205, 40, -1268), V(-1205, 39, -1268), V(-1206, 40, -1268), V(-1206, 39, -1268), V(-1206, 40, -1269), V(-1206, 39, -1269), V(-1207, 40, -1269)];
/** The two floor blocks of the trench under a cell beside a fall's landing. */
const UNDER_THE_RUN = [V(-1206, 40, -1268), V(-1206, 40, -1269)];
const START = V(-1191, 38, -1269);
const GOAL = new goals.GoalNear(-1219, 42, -1287, 2);

/** A bot over `world` with what mineflayer-pathfinder's Movements and A* read (lavaShore9v.test's). */
function plannerBot(world: SiteWorld): Bot {
  return {
    registry: mcData,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:the_nether" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The hunt's walk's planner over the place (setupNavigation's moves on foot, calm: lavaNeverCost, 6d's and 9v's step rules, dontCreateFlow; with `rule`, 10x's break rule). */
function planOver(world: SiteWorld, from: Vec3, rule: boolean): Planned {
  const bot = plannerBot(world);
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = false;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  m.dontCreateFlow = true;
  (m as unknown as { liquidCost: number }).liquidCost = 4;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  keepOffLavaAndFire(bot, m);
  const look = lookupIn(world);
  m.exclusionAreasStep.push((b: { position?: Vec3 }) => (b.position ? lavaNeverCost(look, b.position) : 0));
  m.exclusionAreasStep.push((b: { position?: Vec3 }) => (b.position && lavaStreamBeside(look, b.position) ? FORBIDDEN : 0));
  m.exclusionAreasStep.push((b: { position?: Vec3 }) => (b.position && lavaOverTheFeetBeside(look, b.position) ? FORBIDDEN : 0));
  if (rule) m.exclusionAreasBreak.push(lavaOverDigRule(look));
  return new AStar(new Move(from.x, from.y, from.z, 0, 0), m, GOAL, 20000, 20000).compute();
}

const digs = (r: Planned): string[] => r.path.flatMap((n) => n.toBreak.map(key));
const nodes = (r: Planned): string => r.path.map((n) => `${key(n)}${n.toBreak.length ? `[${n.toBreak.map(key).join(" ")}]` : ""}`).join(" ");

test("10x: the place before and after: the trench's 7 blocks there before, open after with lava in them; the falls' landings beside the cells over its floor", () => {
  const b = lookupIn(before());
  const a = lookupIn(after());
  for (const c of TRENCH) {
    assert.equal(b(c)?.boundingBox, "block", `before ${key(c)}`);
    // The escape's wall went into (-1206, 40, -1269) ("wall off (-1206, 40, -1269)", a cobblestone).
    if (key(c) === "-1206,40,-1269") assert.equal(a(c)?.name, "cobblestone");
    else assert.notEqual(a(c)?.boundingBox, "block", `after ${key(c)}`);
  }
  for (const c of [V(-1206, 40, -1268), V(-1206, 39, -1268), V(-1205, 39, -1268), V(-1206, 39, -1269)]) assert.equal(a(c)?.name, "lava", `after: lava in ${key(c)}`);
  // The landings: falling lava on the floor, before and after.
  for (const c of [V(-1207, 41, -1268), V(-1206, 41, -1270)]) {
    assert.equal(b(c)?.name, "lava", key(c));
    assert.equal(a(c)?.name, "lava", key(c));
  }
  // The cells over the trench's floor: air before (the plants the run had there the lava took), the landings' lava after.
  for (const c of [V(-1206, 41, -1268), V(-1206, 41, -1269)]) {
    assert.notEqual(b(c)?.name, "lava", `before ${key(c)}`);
    assert.equal(a(c)?.name, "lava", `after ${key(c)}`);
  }
});

test("10x lavaBesideTheCellOver: the trench's floor blocks under a cell beside a landing; not the first dig, not a block under a solid, not one far off", () => {
  const look = lookupIn(before());
  assert.deepEqual(key(lavaBesideTheCellOver(look, V(-1206, 40, -1268))!), "-1207,41,-1268");
  assert.deepEqual(key(lavaBesideTheCellOver(look, V(-1206, 40, -1269))!), "-1206,41,-1270");
  // The trench's first dig: the cell over it has no lava beside it (the landing two off).
  assert.equal(lavaBesideTheCellOver(look, V(-1205, 40, -1268)), null);
  // Under a solid block (the trench's floor at y 39: the floor block at 40 over it): nothing comes in from over it.
  assert.equal(lavaBesideTheCellOver(look, V(-1206, 39, -1268)), null);
  // The forest floor at the walk's start.
  assert.equal(lavaBesideTheCellOver(look, V(-1191, 37, -1269)), null);
  // Lava in the cell over the block: that cell.
  assert.equal(key(lavaBesideTheCellOver(look, V(-1207, 40, -1268))!), "-1207,41,-1268");
  // The rule's verdict: forbidden (the plugin's "can't break" is 100 and more).
  const rule = lavaOverDigRule(look);
  assert.ok(rule({ position: V(-1206, 40, -1268) }) >= 100);
  assert.equal(rule({ position: V(-1205, 40, -1268) }), 0);
  assert.equal(rule({}), 0);
});

test("10x z10n-s1: the hunt's walk from the run's start: the line's plan digs the run's trench under the landings; with the rule none under a cell beside lava", () => {
  const world = before();
  const look = lookupIn(world);
  const line = planOver(world, START, false);
  assert.equal(line.status, "success", nodes(line));
  const lineDigs = digs(line);
  // The run's 7 blocks are the plan's first 7 digs, in its order.
  assert.deepEqual(lineDigs.slice(0, 7), TRENCH.map(key), nodes(line));
  for (const c of UNDER_THE_RUN) assert.ok(lineDigs.includes(key(c)), `the line digs ${key(c)}`);
  const fix = planOver(world, START, true);
  assert.equal(fix.status, "success", nodes(fix));
  const fixDigs = digs(fix);
  for (const c of UNDER_THE_RUN) assert.ok(!fixDigs.includes(key(c)), `the fix digs ${key(c)}: ${nodes(fix)}`);
  assert.deepEqual(fixDigs.filter((d) => lavaBesideTheCellOver(look, V(...(d.split(",").map(Number) as [number, number, number])))), [], nodes(fix));
});

const opts = (o: Partial<WayOptions> = {}): WayOptions => ({ blocks: true, maxPillar: 3, digMs: () => 500, dimension: "the_nether", ...o });

test("10x, the owner's word (2026-11-26): in the trench as the death left it, with pearls the pearl first; with none the ways as before", () => {
  const look = lookupIn(after());
  const feet = V(-1206, 39, -1268);
  const withPearls = planWays(look, feet, opts({ pearls: 9 })).map((w) => w.kind);
  assert.equal(withPearls[0], "pearl", withPearls.join(", "));
  const without = planWays(look, feet, opts({ pearls: 0 })).map((w) => w.kind);
  assert.ok(!without.includes("pearl"), without.join(", "));
  assert.deepEqual(withPearls.slice(1), without, "the rest as without");
});

test("10x: the pearl's aim from the trench (as the death left it, the escape's wall out): none from its floor; from 0.6 up one whose teleport point is over a landing, not the floor 2.7 off (its point the trench's cell); 14v: from its floor one too", () => {
  const world = siteWorld(readSite("10x-z10n-forestlava"), outside, 1);
  world.setBlockStateId(V(-1206, 40, -1269), world.getBlock(V(-1206, 40, -1268)).stateId);
  const look = lookupIn(world);
  const eyes = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x, y: y + 1.62, z });
  // On the trench's floor (the run's first hurt, and the step's cell): its walls over the eyes.
  assert.equal(lineAim(() => aimPearl(look, eyes(-1205.5, 39, -1268.3))), null);
  assert.equal(lineAim(() => aimPearl(look, eyes(-1205.5, 39, -1267.6))), null);
  // 14v (the knob on): from the floor too an aim every draw of the spread lands, a throw at a side that puts the body over a
  // landing beside the trench (the line asked for a floor's top, which no throw from under the walls comes down on).
  for (const from of [eyes(-1205.5, 39, -1268.3), eyes(-1205.5, 39.6, -1268.3)]) {
    const fix = aimPearl(look, from);
    assert.ok(fix && fix.holds && fix.share === 1, JSON.stringify(fix));
    assert.ok(arrivesOnLanding(look, fix.arrive), JSON.stringify(fix));
    assert.ok(!TRENCH.some((c) => c.x === fix.cell.x && c.z === fix.cell.z), `not into the trench: ${key(fix.cell)}`);
  }
  // The server's own throw to the floor 2.7 off (pitch 13.4 down from the eyes at 41.82): it hits in its 2nd tick and the
  // body is put where the pearl was after the 1st, (-1204.4, 41.4, -1267.3), over the trench (the server test: "landed at
  // -1204.4, 41.3, -1267.3", back in the trench).
  const start = V(-1205.5, 40.2 + 1.62 - PEARL_FROM_EYES, -1268.3);
  const yaw = Math.atan2(-(-1203.5 - start.x), -(-1266.5 - start.z));
  const hit = pearlFlight(look, start, lookDirection(yaw, (-13.4 * Math.PI) / 180).scaled(PEARL_SPEED))!;
  assert.equal(hit.ticks, 2);
  assert.deepEqual([Math.floor(hit.from.x), Math.floor(hit.from.z)], [-1205, -1268]);
  assert.equal(arrivesOnLanding(look, hit.from), false);
  // Lifted 0.6 in the lava (jump held): an aim that holds, its teleport point over a landing.
  const up = lineAim(() => aimPearl(look, eyes(-1205.5, 39.6, -1268.3)));
  assert.ok(up && up.holds, JSON.stringify(up));
  assert.ok(arrivesOnLanding(look, up!.arrive), JSON.stringify(up));
  assert.notEqual(key(up!.cell), "-1204,41,-1267");
});
